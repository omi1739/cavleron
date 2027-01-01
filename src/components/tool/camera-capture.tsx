"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { Spinner } from "@/components/ui";

export interface CameraCaptureProps {
  /** Called with a JPEG of the current frame when the user presses Capture. */
  onCapture: (blob: Blob, fileName: string, width: number, height: number) => void;
  onClose: () => void;
  /** True while the captured photo is being processed. */
  busy?: boolean;
  /** Label for the capture button, e.g. "Capture page". */
  captureLabel?: string;
}

type CameraState = "idle" | "starting" | "live";

export function describeCameraError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission was blocked. Allow camera access in your browser's site settings and try again, or add photos from your gallery instead.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found on this device. You can still add photos from your gallery.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The camera is busy or could not be started. Close the app using it and try again, or add photos from your gallery.";
  }
  if (name === "OverconstrainedError") {
    return "This camera does not support the requested resolution. Try again, or add photos from your gallery.";
  }
  if (name === "SecurityError") {
    return "The browser blocked camera access on this page. Camera access needs an https address (or localhost).";
  }
  return "The camera could not be started. Check your browser's camera permission and try again, or add photos from your gallery.";
}

/**
 * Camera capture for the scanner.
 *
 * The stream is only requested after the user presses "Start camera", never on
 * mount, and the microphone is never requested. The stream is stopped when the
 * panel closes or the component unmounts.
 */
export function CameraCapture({ onCapture, onClose, busy = false, captureLabel = "Capture page" }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CameraState>("idle");
  const [mounted, setMounted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [facingNow, setFacingNow] = useState("environment");
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setTorchOn(false);
    setHasTorch(false);
  }, []);

  const startCamera = useCallback(
    async (mode: "environment" | "user") => {
      setError(null);
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setError(
          "This browser does not offer camera access. You can still add photos from your gallery or use your phone's own camera app and add the picture here.",
        );
        setState("idle");
        return;
      }

      setState("starting");
      stopStream();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          // Video only: the microphone is never requested.
          audio: false,
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        const track = stream.getVideoTracks()[0];
        const capabilities = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        setHasTorch(Boolean(capabilities?.torch));
        const settings = track?.getSettings?.() as { facingMode?: string } | undefined;
        setFacingNow(settings?.facingMode ?? mode);
        setState("live");
      } catch (err) {
        stopStream();
        setError(describeCameraError(err));
        setState("idle");
      }
    },
    [stopStream],
  );

  useEffect(() => stopStream, [stopStream]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const switchCamera = () => {
    const next = facing === "environment" ? "user" : "environment";
    setFacing(next);
    void startCamera(next);
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] } as unknown as MediaTrackConstraints);
      setTorchOn(next);
    } catch {
      setHasTorch(false);
      setError(
        "This camera does not let the page control its light. Use your phone's own camera app if you need the flash.",
      );
    }
  };

  const capture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setError("Your browser could not capture the camera frame. Please add a photo from your gallery instead.");
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("The photo could not be saved from the camera. Please try again.");
          return;
        }
        onCapture(blob, `scan-${Date.now()}.jpg`, canvas.width, canvas.height);
      },
      "image/jpeg",
      0.93,
    );
  };

  if (!mounted) return null;

  const safeTop = {
    paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.625rem)",
    paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
    paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
  };
  const safeBottom = {
    paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)",
    paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
    paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex h-[100dvh] w-full flex-col overflow-hidden bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Camera capture"
    >
      {/* Viewfinder — fills the whole screen behind the controls */}
      <div className="absolute inset-0 z-0 overflow-hidden bg-black">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video
          ref={videoRef}
          playsInline
          muted
          className={cx(
            "absolute inset-0 h-full w-full object-cover transition-opacity duration-300",
            state === "live" ? "opacity-100" : "opacity-0",
          )}
        />
        {state !== "live" && (
          <div
            className="absolute inset-0 grid place-items-center px-6 text-center"
            style={{
              paddingTop: "calc(env(safe-area-inset-top, 0px) + 4.5rem)",
              paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 9rem)",
            }}
          >
            <div className="max-w-sm">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-white/10">
                <Icon name="eye" className="h-6 w-6 text-white" />
              </span>
              <p className="mt-3 text-sm font-semibold text-white">
                {state === "starting" ? "Starting the camera…" : "The camera is off"}
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-white/65">
                Your browser will ask for permission to use the camera. Choose the back camera for documents.
              </p>
              {error && (
                <p
                  role="alert"
                  className="mt-3 rounded-xl border border-[#ff9d94]/40 bg-[#ff9d94]/10 px-3.5 py-2.5 text-left text-xs leading-relaxed text-[#ffb4ad]"
                >
                  {error}
                </p>
              )}
              {state !== "starting" && (
                <button
                  type="button"
                  onClick={() => void startCamera(facing)}
                  className="mt-4 inline-flex select-none items-center justify-center gap-2 rounded-full bg-[#1f9d78] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#178566] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ec9a4]"
                >
                  <Icon name="play" className="h-4 w-4" />
                  Start camera
                </button>
              )}
              <p className="mt-4 text-[11px] leading-relaxed text-white/45">
                The camera is only switched on when you press Start camera, and it is switched off again as soon
                as you close this panel. The microphone is never requested. Nothing you capture leaves your device.
              </p>
            </div>
          </div>
        )}
        {state === "live" && (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div
              className="absolute inset-x-[7%] rounded-lg border border-white/40"
              style={{
                top: "calc(env(safe-area-inset-top, 0px) + 5.5rem)",
                bottom: "calc(env(safe-area-inset-bottom, 0px) + 10rem)",
              }}
            >
              <span className="absolute -left-0.5 -top-0.5 h-9 w-9 rounded-tl-lg border-l-4 border-t-4 border-white/85" />
              <span className="absolute -right-0.5 -top-0.5 h-9 w-9 rounded-tr-lg border-r-4 border-t-4 border-white/85" />
              <span className="absolute -bottom-0.5 -left-0.5 h-9 w-9 rounded-bl-lg border-b-4 border-l-4 border-white/85" />
              <span className="absolute -bottom-0.5 -right-0.5 h-9 w-9 rounded-br-lg border-b-4 border-r-4 border-white/85" />
            </div>
          </div>
        )}
      </div>

      {/* Top bar — floats over the full-screen viewfinder */}
      <div
        className="absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 via-black/45 to-transparent px-3 pb-10"
        style={safeTop}
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">Take a photo</p>
          <p className="truncate text-[11px] text-white/55">
            {state === "live" ? "Camera on · nothing leaves this device" : "Camera off"}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {state === "live" && hasTorch && (
            <button
              type="button"
              onClick={() => void toggleTorch()}
              aria-pressed={torchOn}
              className={cx(
                "inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition",
                torchOn
                  ? "border-[#f0c06a] bg-[#f0c06a]/30 text-[#f6d79a]"
                  : "border-white/20 text-white/85 hover:bg-white/10",
              )}
            >
              <Icon name="sparkle" className="h-4 w-4" />
              {torchOn ? "Light on" : "Light"}
            </button>
          )}
          <button
            type="button"
            onClick={switchCamera}
            disabled={state === "starting"}
            aria-label={facingNow === "user" ? "Use back camera" : "Switch to front camera"}
            title={facingNow === "user" ? "Use back camera" : "Switch to front camera"}
            className="grid h-10 w-10 place-items-center rounded-full border border-white/20 text-white/85 transition hover:bg-white/10 disabled:opacity-50"
          >
            <Icon name="swap" className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-white/20 px-3 text-xs font-semibold text-white/85 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ec9a4]"
          >
            <Icon name="x" className="h-4 w-4" />
            Close camera
          </button>
        </div>
      </div>

      {/* Bottom controls — float over the full-screen viewfinder */}
      <div
        className="absolute inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2.5 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-3 pt-12"
        style={safeBottom}
      >
        {error && state === "live" && (
          <p
            role="alert"
            className="max-w-md rounded-xl border border-[#ff9d94]/40 bg-[#ff9d94]/10 px-3.5 py-2 text-center text-xs leading-relaxed text-[#ffb4ad]"
          >
            {error}
          </p>
        )}
        <div className="flex w-full max-w-md items-center gap-3">
          <div className="flex flex-1 justify-start">
            {state === "live" && (
              <button
                type="button"
                onClick={() => {
                  stopStream();
                  setState("idle");
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/20 px-3 text-xs font-semibold text-white/85 transition hover:bg-white/10"
              >
                <Icon name="pause" className="h-4 w-4" />
                Stop camera
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={capture}
            disabled={state !== "live" || busy}
            aria-label={captureLabel}
            className="grid h-[72px] w-[72px] shrink-0 place-items-center rounded-full border-[3px] border-white/90 bg-white/10 transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3ec9a4] disabled:opacity-45"
          >
            {busy ? (
              <Spinner className="h-6 w-6 text-white" />
            ) : (
              <span className="h-[56px] w-[56px] rounded-full bg-white" />
            )}
          </button>
          <div className="flex flex-1 justify-end">
            <span className="w-10" aria-hidden="true" />
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-white/60">
          {state === "starting" && <Spinner className="h-3.5 w-3.5" />}
          {busy ? "Saving the photo…" : captureLabel}
        </p>
      </div>
    </div>,
    document.body,
  );
}
