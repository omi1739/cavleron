"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons";
import { Spinner } from "@/components/ui";
import { cx } from "@/lib/cx";
import { getErrorMessage } from "@/lib/errors";
import { LIMITS, inspectImage, validateImageFile, type ImageKind } from "@/lib/files";
import { cancelScanProcessing, detectDocumentQuad, detectFrame, renderScanPage } from "@/lib/scanner/client";
import type { ScanAdjustments, ScanFilter } from "@/lib/scanner/enhance";
import { EMPTY_MARKS, applyPageMarks, type PageMarks } from "@/lib/scanner/marks";
import { createPdfFromImages } from "@/lib/pdf/client";
import { PdfPreviewDialog } from "./pdf-preview-dialog";
import {
  QUAD_CORNER_KEYS,
  insetQuad,
  lerpQuad,
  quadArea,
  suggestRotation,
  type Quad,
} from "@/lib/scanner/math";
import { SCAN_MIN_QUAD_AREA, SCAN_PAGE_EDGE, type ScanTarget } from "@/lib/scanner/types";
import {
  EMPTY_QUAD_TRACKER,
  advanceQuadTracker,
  quadsAgree,
  type QuadTrackerState,
} from "@/lib/scanner/track";
import { describeCameraError } from "./camera-capture";
import { ScanPageEditor, type ScanEditorValue } from "./scan-page-editor";

const ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
const MAX_SHOTS = LIMITS.MAX_IMAGES_TO_PDF;

/** How long to wait between two live edge-detection runs. */
const LIVE_INTERVAL_MS = 140;
/** Never run detections back-to-back — a slow phone needs a short breather. */
const LIVE_MIN_GAP_MS = 40;
/** Longest side of the viewfinder frame grabbed for live detection. */
const LIVE_FRAME_EDGE = 384;
/** How strongly the drawn outline eases towards the newest detection, per frame. */
const OUTLINE_EASING = 0.3;
/** Corner distance (normalised) a page may jitter around its steady anchor for Auto. */
const STABLE_TOLERANCE = 0.04;
/** Consecutive steady outlines before Auto mode fires the shutter. */
const STABLE_FRAMES = 4;
/** Consecutive matching detections before a live outline is shown, and before switching to a different one. */
const TRACK_AGREE_TOLERANCE = 0.045;
const TRACK_CONFIRM_FRAMES = 2;
const TRACK_SWITCH_FRAMES = 3;
/** Misses tolerated before the last good outline disappears from view. */
const OUTLINE_HOLD_MISSES = 3;
/** Grace period after switching to Auto, so it can never fire by surprise. */
const AUTO_ARM_DELAY_MS = 1500;
/** Pause after an auto-capture so the next page can be put in place. */
const AUTO_CAPTURE_COOLDOWN_MS = 1800;
/** Mean brightness (0–255) below which Auto flash switches the light on. */
const DARK_THRESHOLD = 62;
const BRIGHT_THRESHOLD = 96;

type CaptureMode = "single" | "batch" | "auto";
type CameraState = "starting" | "live" | "failed";
type TorchMode = "auto" | "on" | "off";

interface ShotPage {
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

interface Shot {
  id: string;
  file: File;
  kind: ImageKind;
  /** Object URL of the raw capture, used for the thumbnail strip. */
  url: string;
  /** Pixel size of the source photo — needed for auto-rotation. */
  width: number;
  height: number;
  quad: Quad;
  /** True once edge detection has been attempted for this shot. */
  checked: boolean;
  detected: boolean;
  note: string | null;
  filter: ScanFilter;
  adjust: ScanAdjustments;
  /** Watermark and signature stamped onto the page when it is rendered. */
  marks: PageMarks;
  status: "processing" | "ready" | "failed";
  page: ShotPage | null;
}

export interface ScanCameraSessionProps {
  /** Called with one File per page when the user taps Done. */
  onDone: (files: File[]) => void;
  /** Called when the camera is closed without capturing anything. */
  onCancel: () => void;
  /** Detection tuning: a receipt or ID card looks for a much smaller outline. */
  target?: ScanTarget;
  /** Filter every new shot starts with. */
  defaultFilter?: ScanFilter;
  /** How many shots this session may hold — the caller may already have pages. */
  maxShots?: number;
}

let idCounter = 0;
const nextId = () => {
  idCounter += 1;
  return `shot-${Date.now().toString(36)}-${idCounter}`;
};

function isCancelled(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: string }).code === "cancelled");
}

/* ───────────────────────────── shutter feedback ───────────────────────────── */

let audioContext: AudioContext | null = null;

/** Short synthesized click — no audio file is loaded and the mic is never used. */
function playShutterSound() {
  try {
    const Ctor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!audioContext) audioContext = new Ctor();
    const context = audioContext;
    if (context.state === "suspended") void context.resume();
    const start = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "square";
    oscillator.frequency.setValueAtTime(1180, start);
    oscillator.frequency.exponentialRampToValueAtTime(190, start + 0.07);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.13, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.13);
  } catch {
    /* Sound is a nicety — never block a capture on it. */
  }
}

function tickHaptic() {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(15);
  } catch {
    /* Not every browser exposes vibration. */
  }
}

/* ───────────────────────────── frame helpers ───────────────────────────── */

/** Reused so a frame grab costs no allocations — this runs many times a second. */
let frameCanvas: HTMLCanvasElement | null = null;

/**
 * Grab the current video frame as raw RGBA pixels. Nothing is encoded: the
 * pixels go to the worker as-is, which is what makes the outline responsive
 * enough to feel live instead of lumpy.
 */
function grabFramePixels(video: HTMLVideoElement, maxEdge: number): ImageData | null {
  const longest = Math.max(video.videoWidth, video.videoHeight);
  if (!longest) return null;
  const scale = Math.min(1, maxEdge / longest);
  if (!frameCanvas) frameCanvas = document.createElement("canvas");
  const canvas = frameCanvas;
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

const lumaCanvas = typeof document === "undefined" ? null : document.createElement("canvas");
if (lumaCanvas) {
  lumaCanvas.width = 32;
  lumaCanvas.height = 32;
}

/** Mean brightness of a down-scaled frame — used by the Auto flash mode. */
function measureLuminance(video: HTMLVideoElement): number | null {
  if (!lumaCanvas) return null;
  const ctx = lumaCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.drawImage(video, 0, 0, lumaCanvas.width, lumaCanvas.height);
    const { data } = ctx.getImageData(0, 0, lumaCanvas.width, lumaCanvas.height);
    let total = 0;
    for (let index = 0; index < data.length; index += 4) {
      total += 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
    }
    return total / (data.length / 4);
  } catch {
    return null;
  }
}

/**
 * Kick the scanner worker with a throwaway frame so OpenCV.js is fetched and
 * compiled while the camera is still starting. Without this the first real
 * detection stalls for seconds on the WebAssembly load — the single biggest
 * reason the viewfinder feels laggy on a phone.
 */
async function warmUpDetector(): Promise<void> {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 64, 64);
    // Raw pixels avoid depending on worker-side image decoding just to warm up.
    await detectFrame(ctx.getImageData(0, 0, 64, 64), "document");
  } catch {
    /* warming up is best-effort — the first frame just takes the usual path */
  }
}

interface OutlineBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Draws the detected outline and eases towards the newest detection on every
 * animation frame. The detector only runs a few times a second, but easing
 * between results is what makes it read as smooth instead of lumpy — and it
 * renders in isolation, so animating it never re-renders the camera controls.
 */
function LiveOutline({
  target,
  settled,
  box,
}: {
  target: Quad | null;
  settled: boolean;
  box: OutlineBox | null;
}) {
  const [shown, setShown] = useState<Quad | null>(null);
  const targetRef = useRef(target);
  const shownRef = useRef<Quad | null>(null);
  targetRef.current = target;

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let frame = 0;
    const tick = () => {
      const nextTarget = targetRef.current;
      const current = shownRef.current;
      if (!nextTarget) {
        if (current) {
          shownRef.current = null;
          setShown(null);
        }
      } else if (!current || reduced || quadsAgree(current, nextTarget, 0.003)) {
        if (current !== nextTarget) {
          shownRef.current = nextTarget;
          setShown(nextTarget);
        }
      } else {
        const eased = lerpQuad(current, nextTarget, OUTLINE_EASING);
        shownRef.current = eased;
        setShown(eased);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  if (!shown || !box) return null;
  const points = QUAD_CORNER_KEYS.map(
    (key) => `${(shown[key].x * 100).toFixed(2)},${(shown[key].y * 100).toFixed(2)}`,
  ).join(" ");

  return (
    <div
      className="pointer-events-none absolute"
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full">
        <polygon
          points={points}
          fill={settled ? "rgba(31,157,120,0.24)" : "rgba(126,230,198,0.12)"}
          stroke={settled ? "#3ee6b4" : "rgba(126,230,198,0.9)"}
          strokeWidth={settled ? 3 : 2}
          strokeLinejoin="round"
          strokeDasharray={settled ? undefined : "8 6"}
          vectorEffect="non-scaling-stroke"
        />
        {settled &&
          QUAD_CORNER_KEYS.map((key) => (
            <circle key={key} cx={shown[key].x * 100} cy={shown[key].y * 100} r="1.6" fill="#3ee6b4" />
          ))}
      </svg>
    </div>
  );
}

const BUTTON_BASE =
  "inline-flex select-none items-center justify-center gap-2 rounded-full font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-55";

/**
 * CamScanner-style capture session: a full-screen camera with Single, Batch and
 * Auto shooting, live page-edge detection drawn over the viewfinder, automatic
 * shutter fire once the page is steady, automatic upright rotation, and a
 * thumbnail strip you can tap to adjust any page before it becomes a PDF page.
 *
 * The camera is only switched on while this component is mounted, and the
 * microphone is never requested. Nothing leaves the device.
 */
export function ScanCameraSession({
  onDone,
  onCancel,
  target = "document",
  defaultFilter = "auto",
  maxShots = MAX_SHOTS,
}: ScanCameraSessionProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const shotsRef = useRef<Shot[]>([]);
  const queueRef = useRef<string[]>([]);
  const pumpingRef = useRef(false);
  const stampRef = useRef(Date.now().toString(36));
  const flashTimerRef = useRef<number | null>(null);

  const [cameraState, setCameraState] = useState<CameraState>("starting");
  const [mounted, setMounted] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchMode, setTorchMode] = useState<TorchMode>("auto");
  const [flash, setFlash] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);

  const [mode, setMode] = useState<CaptureMode>("single");
  const [shots, setShots] = useState<Shot[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [liveQuad, setLiveQuad] = useState<Quad | null>(null);
  const [liveDetected, setLiveDetected] = useState(false);
  const [steady, setSteady] = useState(0);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [videoSize, setVideoSize] = useState({ width: 0, height: 0 });
  const [pdfPreview, setPdfPreview] = useState<{
    blob: Blob;
    filename: string;
    pageCount: number;
    pages: Blob[];
  } | null>(null);
  const [pdfBuilding, setPdfBuilding] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  /** Refs mirror the visible outline so tiny jitter doesn't re-render the UI. */
  const liveQuadRef = useRef<Quad | null>(null);
  const liveDetectedRef = useRef(false);
  const steadyShownRef = useRef(0);

  // Always invalidate any in-flight live detection when the PDF preview opens.
  const pdfPreviewOpenRef = useRef(false);

  // Mirrors used by the timed loops so they never restart on every render.
  const modeRef = useRef(mode);
  const autoRotateRef = useRef(autoRotate);
  const soundRef = useRef(soundOn);
  const editingRef = useRef<string | null>(editingId);
  const torchModeRef = useRef(torchMode);
  const torchOnRef = useRef(torchOn);
  const stableRef = useRef(0);
  /** Outline the Auto steady run started at — small jitter around it is fine. */
  const steadyAnchorRef = useRef<Quad | null>(null);
  /** Confirmed outline state — filters single-frame false positives and jumps. */
  const trackerRef = useRef<QuadTrackerState>({ ...EMPTY_QUAD_TRACKER });
  /** When Auto mode was switched on — it may not fire before this settles. */
  const autoArmedRef = useRef(0);
  const lastCaptureRef = useRef(0);
  /** Turned on by ?scan-debug — prints the live detector's real numbers. */
  const debugEnabledRef = useRef(false);
  const debugStatsRef = useRef({ runs: 0, found: 0, last: 0 });
  const [hud, setHud] = useState<string | null>(null);
  modeRef.current = mode;
  autoRotateRef.current = autoRotate;
  soundRef.current = soundOn;
  editingRef.current = editingId;
  torchModeRef.current = torchMode;
  torchOnRef.current = torchOn;

  /* ───────────────────────────── camera ───────────────────────────── */

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) for (const track of stream.getTracks()) track.stop();
    if (videoRef.current) videoRef.current.srcObject = null;
    setTorchOn(false);
    torchOnRef.current = false;
    setHasTorch(false);
    setVideoSize({ width: 0, height: 0 });
  }, []);

  const startCamera = useCallback(
    async (requested: "environment" | "user") => {
      setCameraError(null);
      setCameraState("starting");
      stopStream();
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          "This browser does not offer camera access. You can still pick photos from your gallery instead.",
        );
        setCameraState("failed");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          // Video only: the microphone is never requested.
          audio: false,
          video: {
            facingMode: { ideal: requested },
            // Prefer a high-resolution stream so captured pages stay crisp;
            // phones that top out at 1080p simply pick their closest mode.
            width: { ideal: 2560 },
            height: { ideal: 1440 },
          },
        });
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
          setVideoSize({ width: video.videoWidth, height: video.videoHeight });
        }
        const track = stream.getVideoTracks()[0];
        const capabilities = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        setHasTorch(Boolean(capabilities?.torch));
        const settings = track?.getSettings?.() as { facingMode?: string } | undefined;
        setFacing(settings?.facingMode === "user" ? "user" : "environment");
        setCameraState("live");
      } catch (err) {
        stopStream();
        setCameraError(describeCameraError(err));
        setCameraState("failed");
      }
    },
    [stopStream],
  );

  const resetTracking = useCallback(() => {
    trackerRef.current = { ...EMPTY_QUAD_TRACKER };
    stableRef.current = 0;
    steadyAnchorRef.current = null;
    liveQuadRef.current = null;
    liveDetectedRef.current = false;
    steadyShownRef.current = 0;
    setSteady(0);
    setLiveQuad(null);
    setLiveDetected(false);
  }, []);

  const switchCamera = () => {
    const next = facing === "environment" ? "user" : "environment";
    setFacing(next);
    resetTracking();
    void startCamera(next);
  };

  const applyTorch = useCallback(async (on: boolean) => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: on }] } as unknown as MediaTrackConstraints);
      setTorchOn(on);
      torchOnRef.current = on;
    } catch {
      setHasTorch(false);
    }
  }, []);

  const cycleTorch = () => setTorchMode((current) => (current === "auto" ? "on" : current === "on" ? "off" : "auto"));

  /* ───────────────────────────── shots ───────────────────────────── */

  const commitShots = useCallback((next: Shot[]) => {
    shotsRef.current = next;
    setShots(next);
  }, []);

  const updateShot = useCallback(
    (id: string, patch: Partial<Shot> | ((shot: Shot) => Partial<Shot>)) => {
      const next = shotsRef.current.map((shot) =>
        shot.id === id ? { ...shot, ...(typeof patch === "function" ? patch(shot) : patch) } : shot,
      );
      commitShots(next);
    },
    [commitShots],
  );

  /** Detect the page outline, then perspective-correct and enhance the shot. */
  const pump = useCallback(async () => {
    if (pumpingRef.current) return;
    pumpingRef.current = true;
    try {
      while (queueRef.current.length > 0) {
        const id = queueRef.current[0];
        const shot = shotsRef.current.find((item) => item.id === id);
        if (!shot) {
          queueRef.current.shift();
          continue;
        }

        let quad = shot.quad;
        let detected = false;
        let note: string | null = null;
        try {
          const found = await detectDocumentQuad(shot.file, shot.kind, target);
          quad = found.quad;
          detected = found.detected;
          note = found.warning ?? null;
        } catch (err) {
          if (isCancelled(err)) {
            updateShot(id, { status: "failed", note: "Processing was cancelled." });
            queueRef.current.shift();
            continue;
          }
          // No outline found — fall back to the photo as it is.
        }
        updateShot(id, { quad, detected, checked: true, note });

        try {
          const rotation = autoRotateRef.current ? suggestRotation(quad, shot.width, shot.height) : 0;
          const rendered = await renderScanPage(shot.file, shot.kind, {
            quad,
            filter: shot.filter,
            adjust: shot.adjust,
            rotation,
            maxEdge: SCAN_PAGE_EDGE,
            output: { format: "jpeg", quality: 0.96 },
          });
          const page = await applyPageMarks(rendered.blob, shot.marks);
          updateShot(id, {
            status: "ready",
            page: { blob: page, url: URL.createObjectURL(page), width: rendered.width, height: rendered.height },
          });
        } catch (err) {
          updateShot(id, {
            status: "failed",
            note: isCancelled(err) ? "Processing was cancelled." : getErrorMessage(err, "This photo could not be processed."),
          });
        } finally {
          queueRef.current.shift();
        }
      }
    } finally {
      pumpingRef.current = false;
    }
  }, [updateShot, target]);

  const addShot = useCallback(
    (file: File, kind: ImageKind, queue: boolean, width: number, height: number) => {
      if (shotsRef.current.length >= maxShots) {
        setNotice(
          `This document holds up to ${maxShots} pages. Create your PDF first, then start a new scan for more.`,
        );
        return null;
      }
      const shot: Shot = {
        id: nextId(),
        file,
        kind,
        url: URL.createObjectURL(file),
        width,
        height,
        quad: insetQuad(0),
        checked: false,
        detected: false,
        note: null,
        filter: defaultFilter,
        adjust: {},
        marks: EMPTY_MARKS,
        status: queue ? "processing" : "ready",
        page: null,
      };
      commitShots([...shotsRef.current, shot]);
      if (queue) {
        queueRef.current.push(shot.id);
        void pump();
      }
      return shot;
    },
    [commitShots, pump, maxShots, defaultFilter],
  );

  const removeShot = useCallback(
    (id: string) => {
      const doomed = shotsRef.current.find((item) => item.id === id);
      if (doomed) {
        URL.revokeObjectURL(doomed.url);
        if (doomed.page) URL.revokeObjectURL(doomed.page.url);
      }
      queueRef.current = queueRef.current.filter((queued) => queued !== id);
      commitShots(shotsRef.current.filter((item) => item.id !== id));
      setEditingId((current) => (current === id ? null : current));
    },
    [commitShots],
  );

  const capture = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setNotice("Your browser could not capture the camera frame. Try again, or use the gallery.");
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    if (soundRef.current) playShutterSound();
    tickHaptic();
    setFlash(true);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlash(false), 200);

    // Capture as a very high-quality JPEG rather than a huge PNG: phones can
    // choke decoding multi-megapixel PNGs inside workers, while JPEG 0.98 is
    // visually lossless before the final warp + enhance + 0.96 encode.
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setNotice("The photo could not be saved from the camera. Please try again.");
          return;
        }
        setNotice(null);
        const file = new File([blob], `capture-${Date.now()}.jpg`, { type: "image/jpeg" });
        const shot = addShot(file, "jpeg", modeRef.current !== "single", canvas.width, canvas.height);
        // Single mode reviews the photo straight away, like CamScanner.
        if (shot && modeRef.current === "single") setEditingId(shot.id);
      },
      "image/jpeg",
      0.98,
    );
  }, [addShot]);

  const captureRef = useRef(capture);
  captureRef.current = capture;

  const importFiles = useCallback(
    async (files: File[]) => {
      for (const file of files) {
        try {
          const validated = await validateImageFile(file);
          const info = await inspectImage(file, validated.kind);
          const shot = addShot(file, validated.kind, true, info.width, info.height);
          if (shot && modeRef.current === "single" && shotsRef.current.length === 1) setEditingId(shot.id);
        } catch (err) {
          setNotice(getErrorMessage(err, `“${file.name}” could not be added.`));
        }
      }
    },
    [addShot],
  );

  const editing = editingId ? shots.find((shot) => shot.id === editingId) ?? null : null;

  const saveEdit = useCallback(
    async (shot: Shot, value: ScanEditorValue) => {
      setSaving(true);
      try {
        const rotation = autoRotateRef.current ? suggestRotation(value.quad, shot.width, shot.height) : 0;
        const rendered = await renderScanPage(shot.file, shot.kind, {
          quad: value.quad,
          filter: value.filter,
          adjust: value.adjust,
          rotation,
          maxEdge: SCAN_PAGE_EDGE,
          output: { format: "jpeg", quality: 0.96 },
        });
        const blob = await applyPageMarks(rendered.blob, value.marks);
        const url = URL.createObjectURL(blob);
        const previous = shotsRef.current.find((item) => item.id === shot.id)?.page;
        if (previous) URL.revokeObjectURL(previous.url);
        updateShot(shot.id, {
          quad: value.quad,
          filter: value.filter,
          adjust: value.adjust,
          detected: value.detected,
          note: value.note,
          marks: value.marks,
          checked: true,
          status: "ready",
          page: { blob, url, width: rendered.width, height: rendered.height },
        });
        setEditingId(null);
        setNotice(null);
      } catch (err) {
        if (!isCancelled(err)) {
          setNotice(getErrorMessage(err, "The page could not be saved. Please try again."));
        }
      } finally {
        setSaving(false);
      }
    },
    [updateShot],
  );

  const busyCount = shots.filter((shot) => shot.status === "processing").length;
  const canFinish = shots.length > 0 && busyCount === 0;
  pdfPreviewOpenRef.current = Boolean(pdfPreview);

  /**
   * Build a PDF from the captured pages and show it in a full-screen preview.
   * Uses "original" quality so the already-processed scan JPEGs are embedded
   * as-is — no extra decode/re-encode round trip on the phone.
   */
  const openPdfPreview = useCallback(async () => {
    const list = shotsRef.current;
    if (list.length === 0 || pdfBuilding) return;
    if (list.some((shot) => shot.status === "processing")) {
      setNotice("Wait for the captured pages to finish processing, then view the PDF.");
      return;
    }
    setPdfError(null);
    setNotice(null);
    setPdfBuilding(true);
    try {
      const sources = list.map((shot) => shot.page?.blob ?? shot.file);
      const inputs = await Promise.all(
        list.map(async (shot, index) => {
          const source = sources[index];
          const kind: ImageKind = shot.page ? "jpeg" : shot.kind;
          return {
            id: shot.id || `scan-page-${index + 1}`,
            bytes: await source.arrayBuffer(),
            kind,
            width: shot.page?.width ?? shot.width,
            height: shot.page?.height ?? shot.height,
            rotation: 0,
          };
        }),
      );
      const pdf = await createPdfFromImages(inputs, {
        pageSize: "a4",
        orientation: "auto",
        marginMm: 10,
        quality: "original",
      });
      setPdfPreview({
        blob: pdf.blob,
        filename: `scan-${stampRef.current}.pdf`,
        pageCount: pdf.pageCount,
        pages: sources,
      });
    } catch (err) {
      if (!isCancelled(err)) {
        setPdfError(getErrorMessage(err, "The PDF preview could not be built. Please try again."));
      }
    } finally {
      setPdfBuilding(false);
    }
  }, [pdfBuilding]);

  const finish = useCallback(() => {
    const list = shotsRef.current;
    if (list.length === 0) {
      onCancel();
      return;
    }
    if (list.some((shot) => shot.status === "processing")) return;
    const stamp = stampRef.current;
    const files = list.map((shot, index) => {
      const name = `scan-${stamp}-${index + 1}`;
      if (shot.page) return new File([shot.page.blob], `${name}.jpg`, { type: "image/jpeg" });
      const extension = shot.kind === "png" ? "png" : shot.kind === "webp" ? "webp" : "jpg";
      return new File([shot.file], `${name}.${extension}`, { type: shot.file.type });
    });
    onDone(files);
  }, [onDone]);

  /* ───────────────────────── live edge detection ───────────────────────── */

  useEffect(() => {
    if (cameraState !== "live") return;
    let alive = true;
    let running = false;
    let timerId = 0;

    const schedule = (delay: number) => {
      window.clearTimeout(timerId);
      if (alive) timerId = window.setTimeout(() => void tick(), delay);
    };

    const tick = async () => {
      if (!alive || running) return;
      // Pause while pages are being processed, the crop screen is open or the
      // PDF preview is covering the camera.
      if (queueRef.current.length > 0 || pumpingRef.current || editingRef.current || pdfPreviewOpenRef.current) {
        resetTracking();
        schedule(400);
        return;
      }
      const video = videoRef.current;
      if (!video || !video.videoWidth) {
        schedule(400);
        return;
      }

      running = true;
      const started = performance.now();
      try {
        const frame = grabFramePixels(video, LIVE_FRAME_EDGE);
        if (!frame) return;
        const found = await detectFrame(frame, target);
        if (!alive) return;

        if (debugEnabledRef.current) {
          const stats = debugStatsRef.current;
          stats.runs += 1;
          stats.last = Math.round(performance.now() - started);
          if (found.detected) stats.found += 1;
          if (stats.runs >= 6) {
            setHud(
              `${stats.runs} runs/s · ${stats.last} ms · ${stats.found}/${stats.runs} found · ${frame.width}×${frame.height}`,
            );
            stats.runs = 0;
            stats.found = 0;
          }
        }

        // The tracker only shows an outline after matching detections on
        // consecutive frames; a single noisy frame can neither flash a false
        // outline nor make the displayed one jump. The drawn outline eases
        // towards the confirmed result in its own animation frame.
        const rawQuad = found.detected ? found.quad : null;
        const tracked = advanceQuadTracker(trackerRef.current, rawQuad, {
          agreeTolerance: TRACK_AGREE_TOLERANCE,
          confirmFrames: TRACK_CONFIRM_FRAMES,
          switchFrames: TRACK_SWITCH_FRAMES,
          holdMisses: OUTLINE_HOLD_MISSES,
        });
        trackerRef.current = tracked.state;

        if (tracked.confirmed) {
          // Only push a new outline target to React when it moved noticeably;
          // tiny frame-to-frame jitter is absorbed by the outline easing, which
          // keeps the camera UI from re-rendering several times a second.
          const shown = liveQuadRef.current;
          if (!shown || !quadsAgree(shown, tracked.confirmed, 0.004)) {
            liveQuadRef.current = tracked.confirmed;
            setLiveQuad(tracked.confirmed);
          }
          if (!liveDetectedRef.current) {
            liveDetectedRef.current = true;
            setLiveDetected(true);
          }
          if (rawQuad && tracked.accepted) {
            // Auto-capture counts how long the confirmed outline stays near
            // one steady anchor. Small detector jitter around the anchor is
            // tolerated, but a real move restarts the count so a flickering
            // or drifting shape cannot be mistaken for a steady page.
            const bigEnough = quadArea(tracked.confirmed) >= Math.min(0.08, SCAN_MIN_QUAD_AREA[target]);
            const anchor = steadyAnchorRef.current;
            const heldStill =
              bigEnough &&
              !tracked.jumped &&
              (anchor === null || quadsAgree(anchor, tracked.confirmed, STABLE_TOLERANCE));
            if (heldStill) {
              stableRef.current = Math.min(STABLE_FRAMES + 2, stableRef.current + 1);
              if (anchor === null) steadyAnchorRef.current = tracked.confirmed;
            } else {
              stableRef.current = 1;
              steadyAnchorRef.current = tracked.confirmed;
            }
          } else if (rawQuad) {
            // A conflicting raw outline is still waiting for confirmation —
            // never treat that moment as steady.
            stableRef.current = 0;
            steadyAnchorRef.current = null;
          }
        } else {
          stableRef.current = 0;
          steadyAnchorRef.current = null;
          liveQuadRef.current = null;
          if (liveDetectedRef.current) {
            liveDetectedRef.current = false;
            setLiveDetected(false);
          }
          setLiveQuad(null);
        }
        if (steadyShownRef.current !== stableRef.current) {
          steadyShownRef.current = stableRef.current;
          setSteady(stableRef.current);
        }

        if (
          tracked.confirmed &&
          rawQuad &&
          tracked.accepted &&
          !tracked.jumped &&
          modeRef.current === "auto" &&
          performance.now() - autoArmedRef.current > AUTO_ARM_DELAY_MS &&
          stableRef.current >= STABLE_FRAMES &&
          performance.now() - lastCaptureRef.current > AUTO_CAPTURE_COOLDOWN_MS
        ) {
          lastCaptureRef.current = performance.now();
          stableRef.current = 0;
          steadyShownRef.current = 0;
          setSteady(0);
          steadyAnchorRef.current = null;
          captureRef.current();
        }
      } catch {
        if (!alive) return;
        resetTracking();
      } finally {
        running = false;
        // Always leave a gap, even when detection was fast — running these
        // back-to-back on a phone starves the main thread and feels laggy.
        if (alive) schedule(Math.max(LIVE_MIN_GAP_MS, LIVE_INTERVAL_MS - (performance.now() - started)));
      }
    };

    schedule(250);
    return () => {
      alive = false;
      window.clearTimeout(timerId);
    };
  }, [cameraState, target, resetTracking]);

  /* ─────────────────────────── auto flash ─────────────────────────── */

  useEffect(() => {
    if (cameraState !== "live" || !hasTorch) return;
    let alive = true;
    let timerId = 0;

    const tick = async () => {
      if (!alive) return;
      const current = torchModeRef.current;
      if (current === "on" && !torchOnRef.current) await applyTorch(true);
      else if (current === "off" && torchOnRef.current) await applyTorch(false);
      else if (current === "auto" && !editingRef.current) {
        const video = videoRef.current;
        if (video && video.videoWidth) {
          const luma = measureLuminance(video);
          if (luma !== null) {
            if (luma < DARK_THRESHOLD && !torchOnRef.current) await applyTorch(true);
            else if (luma > BRIGHT_THRESHOLD && torchOnRef.current) await applyTorch(false);
          }
        }
      }
      if (alive) timerId = window.setTimeout(() => void tick(), 1500);
    };

    void tick();
    return () => {
      alive = false;
      window.clearTimeout(timerId);
    };
  }, [cameraState, hasTorch, torchMode, applyTorch]);

  /* ───────────────────────────── lifecycle ───────────────────────────── */

  // Render the overlay into document.body. Fixed dialogs inside the tool's
  // page tree can be trapped by an ancestor transform/filter (or the mobile
  // browser's dynamic toolbar), which is what made the viewfinder stop short
  // of a true full screen on phones.
  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    debugEnabledRef.current =
      typeof window !== "undefined" && new URLSearchParams(window.location.search).has("scan-debug");
    void startCamera("environment");
    void warmUpDetector();
    return () => {
      document.body.style.overflow = previousOverflow;
      stopStream();
      cancelScanProcessing();
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      for (const shot of shotsRef.current) {
        URL.revokeObjectURL(shot.url);
        if (shot.page) URL.revokeObjectURL(shot.page.url);
      }
      shotsRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || pdfPreview) return;
      event.preventDefault();
      if (editingId) setEditingId(null);
      else finish();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [finish, editingId, pdfPreview]);

  // Track the viewfinder box so the live outline can be drawn over `object-cover`.
  useEffect(() => {
    const node = stageRef.current;
    if (!mounted || !node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setStageSize({ width: rect.width, height: rect.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [mounted]);

  const closeOrFinish = () => {
    if (shotsRef.current.length === 0) onCancel();
    else finish();
  };

  /** Where the video frame actually lands inside the (possibly cropped) stage. */
  const overlayBox = useMemo(() => {
    const { width: stageWidth, height: stageHeight } = stageSize;
    const { width: frameWidth, height: frameHeight } = videoSize;
    if (!stageWidth || !stageHeight || !frameWidth || !frameHeight) return null;
    const scale = Math.max(stageWidth / frameWidth, stageHeight / frameHeight);
    const width = frameWidth * scale;
    const height = frameHeight * scale;
    return { left: (stageWidth - width) / 2, top: (stageHeight - height) / 2, width, height };
  }, [stageSize, videoSize]);

  const settled = steady >= STABLE_FRAMES;
  const statusPill = (() => {
    if (cameraState !== "live") return null;
    if (!liveDetected) return { text: "Point at the page", tone: "idle" as const };
    if (mode === "auto") {
      return settled
        ? { text: "Capturing…", tone: "ready" as const }
        : { text: "Hold steady", tone: "found" as const };
    }
    return { text: "Page found", tone: "found" as const };
  })();

  const strip = shots.map((shot, index) => {
    const busy = shot.status === "processing";
    return (
      <li key={shot.id} className="relative shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={() => setEditingId(shot.id)}
          aria-label={`Adjust page ${index + 1}${busy ? " (still processing)" : ""}`}
          className={cx(
            "block h-16 w-12 overflow-hidden rounded-md border bg-black/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ec9a4]",
            shot.status === "failed" ? "border-[#ff9d94]/70" : "border-white/25",
            busy ? "cursor-wait" : "hover:border-[#3ec9a4]",
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shot.url} alt="" className="h-full w-full object-cover" />
        </button>
        <span className="pointer-events-none absolute -left-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#1f9d78] px-1 font-mono text-[10px] font-bold text-white">
          {index + 1}
        </span>
        {busy && (
          <span className="pointer-events-none absolute inset-0 grid place-items-center rounded-md bg-black/55 text-white">
            <Spinner className="h-4 w-4" />
          </span>
        )}
        {shot.status === "failed" && (
          <span
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#b3261e] px-1 py-0.5 text-center text-[9px] font-bold text-white"
            title={shot.note ?? "Could not be processed"}
          >
            RETRY
          </span>
        )}
        <button
          type="button"
          onClick={() => removeShot(shot.id)}
          aria-label={`Remove page ${index + 1}`}
          className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full border border-white/30 bg-black/80 text-white hover:bg-[#b3261e]"
        >
          <Icon name="x" className="h-3 w-3" />
        </button>
      </li>
    );
  });

  if (!mounted) return null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[60] h-[100dvh] w-full overflow-hidden bg-black text-white"
        role="dialog"
        aria-modal="true"
        aria-label="Scan with the camera"
      >
        {/* Top bar — floats over the full-screen viewfinder */}
        <div
          className="absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 via-black/45 to-transparent px-3 pb-10 sm:px-5"
          style={{
            paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.625rem)",
            paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
            paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
          }}
        >
          <button
            type="button"
            onClick={closeOrFinish}
            disabled={shots.length > 0 && busyCount > 0}
            aria-label={shots.length === 0 ? "Close the camera" : "Finish and add the pages"}
            className={cx(
              BUTTON_BASE,
              "h-10 shrink-0 border border-white/20 px-3 text-xs text-white/85 hover:bg-white/10",
              shots.length > 0 && "border-[#1f9d78]/60 bg-[#1f9d78]/15 text-white",
            )}
          >
            {shots.length === 0 ? (
              <Icon name="x" className="h-5 w-5" />
            ) : (
              <>
                <Icon name="check" className="h-4 w-4" />
                Done ({shots.length})
              </>
            )}
          </button>

          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => setAutoRotate((current) => !current)}
              aria-pressed={autoRotate}
              aria-label={`Auto-rotate pages to portrait: ${autoRotate ? "on" : "off"}`}
              title="Auto-rotate pages to portrait"
              className={cx(
                "grid h-10 w-10 place-items-center rounded-full border transition",
                autoRotate
                  ? "border-[#1f9d78] bg-[#1f9d78]/25 text-white"
                  : "border-white/20 text-white/45 hover:bg-white/10",
              )}
            >
              <Icon name="rotateRight" className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setSoundOn((current) => !current)}
              aria-pressed={soundOn}
              aria-label={`Shutter sound: ${soundOn ? "on" : "off"}`}
              title="Shutter sound"
              className={cx(
                "grid h-10 w-10 place-items-center rounded-full border transition",
                soundOn ? "border-white/20 text-white/85 hover:bg-white/10" : "border-white/20 text-white/40 hover:bg-white/10",
              )}
            >
              <Icon name={soundOn ? "volume" : "volumeOff"} className="h-4 w-4" />
            </button>

            {hasTorch && (
              <button
                type="button"
                onClick={cycleTorch}
                aria-label={`Flash: ${torchMode}. Tap to change.`}
                title={`Flash: ${torchMode}`}
                className={cx(
                  "inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition",
                  torchMode === "on"
                    ? "border-[#f0c06a] bg-[#f0c06a]/30 text-[#f6d79a]"
                    : torchMode === "off"
                      ? "border-white/20 text-white/40 hover:bg-white/10"
                      : "border-white/20 text-white/85 hover:bg-white/10",
                )}
              >
                <Icon name="sparkle" className="h-4 w-4" />
                {torchMode === "auto" ? "Auto" : torchMode === "on" ? "On" : "Off"}
              </button>
            )}

            <button
              type="button"
              onClick={switchCamera}
              disabled={cameraState === "starting"}
              aria-label={facing === "user" ? "Switch to the back camera" : "Switch to the front camera"}
              className="grid h-10 w-10 place-items-center rounded-full border border-white/20 text-white/85 transition hover:bg-white/10 disabled:opacity-50"
            >
              <Icon name="swap" className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Viewfinder — fills the whole screen behind the controls */}
        <div ref={stageRef} className="absolute inset-0 z-0 overflow-hidden bg-black">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video
            ref={videoRef}
            playsInline
            muted
            onLoadedMetadata={() => {
              const video = videoRef.current;
              if (video) setVideoSize({ width: video.videoWidth, height: video.videoHeight });
            }}
            className={cx(
              "absolute inset-0 h-full w-full object-cover transition-opacity duration-300",
              cameraState === "live" ? "opacity-100" : "opacity-0",
            )}
          />

          {cameraState !== "live" && (
            <div
              className="absolute inset-0 grid place-items-center px-6 text-center"
              style={{
                paddingTop: "calc(env(safe-area-inset-top, 0px) + 4.5rem)",
                paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 14rem)",
              }}
            >
              <div className="max-w-sm">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-white/10">
                  <Icon name="scan" className="h-6 w-6 text-white" />
                </span>
                <p className="mt-3 text-sm font-semibold text-white">
                  {cameraState === "starting" ? "Starting the camera…" : "The camera is off"}
                </p>
                {cameraError && (
                  <p className="mt-1.5 text-xs leading-relaxed text-white/65">{cameraError}</p>
                )}
                {cameraState === "failed" && (
                  <button
                    type="button"
                    onClick={() => void startCamera(facing)}
                    className={cx(BUTTON_BASE, "mt-4 bg-[#1f9d78] px-5 py-2.5 text-sm text-white hover:bg-[#178566]")}
                  >
                    Try again
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Live outline, drawn straight over the video — only once the detector really locks on */}
          {cameraState === "live" && liveQuad && (
            <LiveOutline target={liveQuad} settled={settled} box={overlayBox} />
          )}

          {/* Status pill */}
          {statusPill && (
            <div
              className="pointer-events-none absolute inset-x-0 z-20 flex justify-center px-4"
              style={{ top: "calc(env(safe-area-inset-top, 0px) + 4.25rem)" }}
            >
              <span
                className={cx(
                  "rounded-full px-3.5 py-1.5 text-[11px] font-semibold shadow-lift backdrop-blur-sm",
                  statusPill.tone === "ready"
                    ? "bg-[#1f9d78] text-white"
                    : statusPill.tone === "found"
                      ? "bg-black/70 text-[#7ee6c6]"
                      : "bg-black/60 text-white/75",
                )}
              >
                {statusPill.text}
              </span>
            </div>
          )}

          {hud && (
            <div
              className="pointer-events-none absolute left-3 z-20 rounded-md bg-black/85 px-2 py-1 font-mono text-[10px] leading-tight text-[#7ee6c6]"
              style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 15rem)" }}
              title="Detector stats — open the page with ?scan-debug"
            >
              {hud}
            </div>
          )}

          {flash && <div className="absolute inset-0 bg-white/70" />}

          {notice && (
            <div
              className="absolute inset-x-3 z-20 mx-auto flex max-w-md items-start gap-2 rounded-xl border border-white/15 bg-black/80 px-3.5 py-2.5 text-xs leading-relaxed text-white/90 shadow-lift sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2"
              style={{ top: "calc(env(safe-area-inset-top, 0px) + 7rem)" }}
            >
              <span className="flex-1">{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss"
                className="shrink-0 rounded p-0.5 text-white/60 hover:text-white"
              >
                <Icon name="x" className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Bottom controls — float over the full-screen viewfinder */}
        <div
          className="absolute inset-x-0 bottom-0 z-30 border-t border-white/10 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-3 pt-10 sm:px-5"
          style={{
            paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)",
            paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
            paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
          }}
        >
          {shots.length > 0 && (
            <div className="mb-2.5 overflow-x-auto pb-1">
              <ul className="flex min-w-min gap-2.5 pr-6">{strip}</ul>
            </div>
          )}

          <div className="mb-2.5 flex flex-wrap items-center justify-center gap-2">
            <div
              className="inline-flex rounded-full border border-white/20 bg-white/10 p-0.5 text-xs font-semibold"
              role="group"
              aria-label="Capture mode"
            >
              {(["single", "batch", "auto"] as CaptureMode[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={mode === option}
                  onClick={() => {
                    setMode(option);
                    // Auto may only start counting once the user picks it.
                    if (option === "auto") autoArmedRef.current = performance.now();
                  }}
                  className={cx(
                    "rounded-full px-3.5 py-1.5 transition",
                    mode === option ? "bg-white text-[#0d1418]" : "text-white/65 hover:text-white",
                  )}
                >
                  {option === "single" ? "Single" : option === "batch" ? "Batch" : "Auto"}
                </button>
              ))}
            </div>
            {shots.length > 0 && (
              <button
                type="button"
                onClick={() => void openPdfPreview()}
                disabled={!canFinish || pdfBuilding}
                aria-label="View captured pages as PDF"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/25 bg-black/45 px-3.5 text-xs font-semibold text-white/90 backdrop-blur-sm transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ec9a4] disabled:opacity-50"
              >
                {pdfBuilding ? (
                  <Spinner className="h-3.5 w-3.5" />
                ) : (
                  <Icon name="file" className="h-4 w-4" />
                )}
                {pdfBuilding ? "Building PDF…" : "View PDF"}
              </button>
            )}
          </div>

          {pdfError && (
            <p
              role="alert"
              className="mx-auto mb-2.5 max-w-md rounded-xl border border-[#ff9d94]/40 bg-[#ff9d94]/10 px-3 py-2 text-center text-xs leading-relaxed text-[#ffb4ad]"
            >
              {pdfError}
            </p>
          )}

          {mode === "auto" && (
            <p className="mx-auto mb-2.5 flex max-w-md items-center justify-center gap-1.5 rounded-full border border-[#f0c06a]/45 bg-[#f0c06a]/15 px-3 py-1.5 text-center text-[11px] font-semibold leading-snug text-[#f6d79a]">
              <Icon name="sparkle" className="h-3.5 w-3.5 shrink-0" />
              Auto-capture is ON — the shutter fires by itself. Tap Single to shoot manually.
            </p>
          )}

          <div className="mx-auto flex max-w-md items-center gap-3">
            <div className="flex flex-1 justify-start">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Add photos from your gallery"
                className="grid h-12 w-12 place-items-center rounded-xl border border-white/20 text-white/85 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ec9a4]"
              >
                <Icon name="image" className="h-5 w-5" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={ACCEPT}
                multiple
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  const list = event.target.files;
                  event.target.value = "";
                  if (list && list.length > 0) void importFiles(Array.from(list));
                }}
              />
            </div>

            <div className="flex flex-col items-center">
              <button
                type="button"
                onClick={capture}
                disabled={cameraState !== "live"}
                aria-label={
                  mode === "single"
                    ? "Capture photo"
                    : mode === "batch"
                      ? "Capture photo in batch mode"
                      : "Capture photo — Auto mode also fires on its own"
                }
                className="grid h-[72px] w-[72px] place-items-center rounded-full border-[3px] border-white/90 bg-white/10 transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3ec9a4] disabled:opacity-45"
              >
                <span
                  className={cx(
                    "h-[56px] w-[56px] rounded-full bg-white transition",
                    mode !== "single" && "bg-[#1f9d78]",
                    settled && mode === "auto" && "ring-4 ring-[#3ee6b4]/60",
                  )}
                />
              </button>
              <span className="mt-1.5 text-[11px] font-medium tabular-nums text-white/60">
                {busyCount > 0
                  ? `Finishing ${busyCount} photo${busyCount === 1 ? "" : "s"}…`
                  : shots.length > 0
                    ? `${shots.length} page${shots.length === 1 ? "" : "s"} captured`
                    : mode === "single"
                      ? "Single mode"
                      : mode === "batch"
                        ? "Batch mode"
                        : "Auto mode"}
              </span>
            </div>

            <div className="flex flex-1 justify-end">
              {shots.length > 0 ? (
                <button
                  type="button"
                  onClick={finish}
                  disabled={!canFinish}
                  className={cx(BUTTON_BASE, "h-11 bg-[#1f9d78] px-4 text-sm text-white hover:bg-[#178566]")}
                >
                  {busyCount > 0 && <Spinner className="h-4 w-4" />}
                  Done ({shots.length})
                </button>
              ) : (
                <span className="w-16" aria-hidden="true" />
              )}
            </div>
          </div>

          <p className="mt-2.5 text-center text-[11px] leading-relaxed text-white/50">
            {mode === "single"
              ? "One photo at a time"
              : mode === "batch"
                ? "Keep shooting — each page is cleaned up"
                : "Hold steady, it shoots for you"}
          </p>
        </div>
      </div>

      {editing && (
        <ScanPageEditor
          file={editing.file}
          kind={editing.kind}
          initial={{
            quad: editing.quad,
            filter: editing.filter,
            adjust: editing.adjust,
            detected: editing.detected,
            note: editing.note,
            marks: editing.marks,
          }}
          detectOnMount={!editing.checked}
          pageNumber={shots.findIndex((shot) => shot.id === editing.id) + 1}
          saving={saving}
          sourceWidth={editing.width}
          sourceHeight={editing.height}
          autoRotate={autoRotate}
          target={target}
          onSave={(value) => void saveEdit(editing, value)}
          onRetake={() => {
            removeShot(editing.id);
            setNotice(null);
          }}
          onClose={() => setEditingId(null)}
        />
      )}
      {pdfPreview && (
        <PdfPreviewDialog
          pdfBlob={pdfPreview.blob}
          filename={pdfPreview.filename}
          pageCount={pdfPreview.pageCount}
          pages={pdfPreview.pages}
          onClose={() => setPdfPreview(null)}
        />
      )}
    </>,
    document.body,
  );
}
