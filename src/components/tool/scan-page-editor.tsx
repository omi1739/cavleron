"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Spinner } from "@/components/ui";
import { Icon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { downloadText } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { IMAGE_LABEL, type ImageKind } from "@/lib/files";
import { useObjectUrl } from "@/lib/hooks/use-object-url";
import {
  createOcrWorker,
  isOcrCancelled,
  OCR_LANGUAGE_OPTIONS,
  type OcrLanguage,
  type OcrWorker,
} from "@/lib/ocr/tesseract";
import {
  MAX_WATERMARK_LENGTH,
  SIGNATURE_DEFAULT_WIDTH,
  applyPageMarks,
  clampSignature,
  normalizeWatermark,
  type PageMarks,
  type SignaturePlacement,
} from "@/lib/scanner/marks";
import { detectDocumentQuad, renderScanPage } from "@/lib/scanner/client";
import type { ScanAdjustments, ScanFilter } from "@/lib/scanner/enhance";
import { insetQuad, isUsableQuad, suggestRotation, type Quad } from "@/lib/scanner/math";
import {
  SCAN_FILTER_OPTIONS,
  SCAN_MIN_QUAD_AREA,
  SCAN_PAGE_EDGE,
  SCAN_PREVIEW_EDGE,
} from "@/lib/scanner/types";
import { QuadEditor } from "./quad-editor";

/** Everything the camera session needs back after the user finishes editing a shot. */
export interface ScanEditorValue {
  quad: Quad;
  filter: ScanFilter;
  adjust: ScanAdjustments;
  detected: boolean;
  note: string | null;
  /** Watermark and signature stamped onto the page when it is saved. */
  marks: PageMarks;
}

export interface ScanPageEditorProps {
  file: File;
  kind: ImageKind;
  initial: ScanEditorValue;
  /** Run edge detection as soon as the editor opens (fresh single shots). */
  detectOnMount: boolean;
  /** 1-based position of this page in the batch, shown in the header. */
  pageNumber: number;
  /** True while the session is rendering the full-resolution page. */
  saving: boolean;
  /** Pixel size of the source photo — used to decide the upright rotation. */
  sourceWidth: number;
  sourceHeight: number;
  /** Whether the camera session turns landscape shots upright automatically. */
  autoRotate: boolean;
  onSave: (value: ScanEditorValue) => void;
  /** Discard this shot and go back to the camera to shoot it again. */
  onRetake: () => void;
  /** Go back to the camera and keep the page exactly as it was saved. */
  onClose: () => void;
}

const ADJUSTMENTS = [
  { key: "shadow", label: "Shadow cleanup", min: 0, max: 100 },
  { key: "brightness", label: "Brightness", min: -60, max: 60 },
  { key: "contrast", label: "Contrast", min: -60, max: 60 },
  { key: "sharpen", label: "Sharpening", min: 0, max: 100 },
] as const;

interface OcrState {
  status: "idle" | "running" | "done" | "error";
  text: string;
  confidence: number | null;
  progress: number;
  label: string;
  error: string | null;
}

const OCR_IDLE: OcrState = {
  status: "idle",
  text: "",
  confidence: null,
  progress: 0,
  label: "",
  error: null,
};

/** Quick placement buttons for the signature, matched against the preview. */
const SIGNATURE_CORNERS = [
  { id: "tl", label: "Top left", x: 0.04, y: 0.04 },
  { id: "tr", label: "Top right", x: 0.64, y: 0.04 },
  { id: "bl", label: "Bottom left", x: 0.04, y: 0.78 },
  { id: "br", label: "Bottom right", x: 0.64, y: 0.78 },
] as const;

function isCancelled(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: string }).code === "cancelled");
}

const BUTTON_BASE =
  "inline-flex select-none items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-55";

/**
 * Full-screen crop and filter step for one captured photo — the CamScanner
 * "adjust the page" screen. The photo keeps its full resolution; only the
 * preview shown here is downscaled for speed.
 */
export function ScanPageEditor({
  file,
  kind,
  initial,
  detectOnMount,
  pageNumber,
  saving,
  sourceWidth,
  sourceHeight,
  autoRotate,
  onSave,
  onRetake,
  onClose,
}: ScanPageEditorProps) {
  const photoUrl = useObjectUrl(file);

  const [quad, setQuad] = useState<Quad>(initial.quad);
  const [filter, setFilter] = useState<ScanFilter>(initial.filter);
  const [adjust, setAdjust] = useState<ScanAdjustments>(initial.adjust);
  const [detected, setDetected] = useState(initial.detected);
  const [note, setNote] = useState<string | null>(initial.note);

  const [detecting, setDetecting] = useState(detectOnMount);
  const [detectProgress, setDetectProgress] = useState(0);
  const [detectLabel, setDetectLabel] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const [preview, setPreview] = useState<{ url: string; width: number; height: number } | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const previewTokenRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);

  /** Upright rotation shared by the live preview and the page that gets saved. */
  const rotation = autoRotate ? suggestRotation(quad, sourceWidth, sourceHeight) : 0;

  const [ocrLanguage, setOcrLanguage] = useState<OcrLanguage>("eng");
  const [ocr, setOcr] = useState<OcrState>(OCR_IDLE);
  const [ocrOpen, setOcrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ocrWorkerRef = useRef<OcrWorker | null>(null);
  const ocrRunRef = useRef(0);

  const [watermark, setWatermark] = useState(initial.marks.watermark);
  const [signature, setSignature] = useState<SignaturePlacement | null>(initial.marks.signature);
  const [padInk, setPadInk] = useState(false);
  const sigPadRef = useRef<HTMLCanvasElement>(null);
  const sigWrapRef = useRef<HTMLDivElement>(null);
  const strokesRef = useRef<Array<Array<{ x: number; y: number }>>>([]);
  const drawingRef = useRef(false);

  const releasePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  };

  // Edge detection runs once, for shots that have not been detected yet.
  useEffect(() => {
    if (!detectOnMount) return;
    let alive = true;
    void (async () => {
      try {
        const found = await detectDocumentQuad(file, kind, "document", (value, label) => {
          if (!alive) return;
          setDetectProgress(value);
          if (label) setDetectLabel(label);
        });
        if (!alive) return;
        setQuad(found.quad);
        setDetected(found.detected);
        setNote(found.warning ?? null);
      } catch (err) {
        if (alive && !isCancelled(err)) {
          setError(
            getErrorMessage(err, "The page outline could not be detected. Drag the four corners onto your page instead."),
          );
        }
      } finally {
        if (alive) {
          setDetecting(false);
          setDetectLabel(undefined);
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live preview of the corrected page, a moment after anything changes.
  useEffect(() => {
    if (detecting) return;
    const token = (previewTokenRef.current += 1);
    const timer = window.setTimeout(() => {
      setPreviewBusy(true);
      void (async () => {
        try {
          const page = await renderScanPage(file, kind, {
            quad,
            filter,
            adjust,
            rotation,
            maxEdge: SCAN_PREVIEW_EDGE,
            output: { format: "jpeg", quality: 0.8 },
          });
          const marked = await applyPageMarks(page.blob, {
            watermark: normalizeWatermark(watermark),
            signature,
          });
          if (previewTokenRef.current !== token) return;
          const url = URL.createObjectURL(marked);
          releasePreview();
          previewUrlRef.current = url;
          setPreview({ url, width: page.width, height: page.height });
        } catch (err) {
          if (previewTokenRef.current === token && !isCancelled(err)) {
            // Keep the last good preview rather than blanking the panel.
          }
        } finally {
          if (previewTokenRef.current === token) setPreviewBusy(false);
        }
      })();
    }, 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quad, filter, adjust, rotation, watermark, signature, detecting, file, kind]);

  // Revoke the preview URL when the editor closes.
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  /* ─────────────────────────── text recognition ─────────────────────────── */

  /** Invalidate the current run and release its worker. */
  const stopOcr = () => {
    ocrRunRef.current += 1;
    const worker = ocrWorkerRef.current;
    ocrWorkerRef.current = null;
    if (worker) void worker.terminate().catch(() => undefined);
  };

  // Never leave an OCR worker running behind a closed editor.
  useEffect(() => () => stopOcr(), []);

  const runOcr = async () => {
    if (ocr.status === "running" || detecting || saving) return;
    const runId = (ocrRunRef.current += 1);
    const alive = () => runId === ocrRunRef.current;
    setOcr({ ...OCR_IDLE, status: "running", progress: 4, label: "Rendering the page…" });
    setOcrOpen(true);
    setCopied(false);
    let worker: OcrWorker | null = null;

    try {
      // OCR gets the corrected page at the photo's own resolution: Tesseract
      // reads small text far better than an upscaled copy, and only very large
      // photos are capped.
      const longestSide = Math.max(sourceWidth, sourceHeight);
      const page = await renderScanPage(file, kind, {
        quad,
        filter,
        adjust,
        rotation,
        maxEdge: longestSide > 3200 ? 3200 : null,
        output: { format: "jpeg", quality: 0.95 },
      });
      if (!alive()) return;

      setOcr((current) => ({ ...current, progress: 12, label: "Loading the OCR engine…" }));
      worker = await createOcrWorker({
        language: ocrLanguage,
        isCancelled: () => !alive(),
        onProgress: (value) => {
          if (!alive()) return;
          setOcr((current) =>
            current.status === "running"
              ? {
                  ...current,
                  progress: Math.max(current.progress, Math.min(97, Math.round(12 + value * 84))),
                  label: "Reading text…",
                }
              : current,
          );
        },
      });
      if (!alive()) {
        await worker.terminate().catch(() => undefined);
        return;
      }
      ocrWorkerRef.current = worker;

      const { data } = await worker.recognize(page.blob);
      if (!alive()) return;
      setOcr({
        status: "done",
        text: data.text.trim(),
        confidence: Number.isFinite(data.confidence) ? Math.round(data.confidence) : null,
        progress: 100,
        label: "Done",
        error: null,
      });
    } catch (err) {
      if (!alive() || isOcrCancelled(err)) return;
      setOcr({
        ...OCR_IDLE,
        status: "error",
        error: getErrorMessage(err, "Text recognition failed. Try a clearer photo or a different language."),
      });
    } finally {
      if (worker) await worker.terminate().catch(() => undefined);
      if (ocrWorkerRef.current === worker) ocrWorkerRef.current = null;
      if (alive()) {
        setOcr((current) =>
          current.status === "running" ? { ...current, status: "idle", progress: 0, label: "" } : current,
        );
      }
    }
  };

  const closeOcr = () => {
    if (ocr.status === "running") {
      stopOcr();
      setOcr(OCR_IDLE);
    }
    setOcrOpen(false);
  };

  const copyOcrText = async () => {
    if (!ocr.text) return;
    try {
      await navigator.clipboard.writeText(ocr.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // The clipboard may be blocked — the text stays selectable.
    }
  };

  const wordCount = ocr.text.trim() ? ocr.text.trim().split(/\s+/).length : 0;

  /* ─────────────────────── watermark & signature ─────────────────────── */

  const redrawPad = () => {
    const canvas = sigPadRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#101418";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of strokesRef.current) {
      if (stroke.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      if (stroke.length === 1) ctx.lineTo(stroke[0].x + 0.1, stroke[0].y);
      for (const point of stroke.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.stroke();
    }
  };

  const padPoint = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = sigPadRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * (canvas.width / Math.max(1, bounds.width)),
      y: (event.clientY - bounds.top) * (canvas.height / Math.max(1, bounds.height)),
    };
  };

  const useSignature = () => {
    const canvas = sigPadRef.current;
    if (!canvas || strokesRef.current.length === 0) return;
    // The pad is transparent, so only the strokes end up in the PNG.
    setSignature(
      clampSignature({ image: canvas.toDataURL("image/png"), x: 0.64, y: 0.78, width: SIGNATURE_DEFAULT_WIDTH }),
    );
  };

  const clearPad = () => {
    strokesRef.current = [];
    redrawPad();
    setPadInk(false);
  };

  const beginSignatureDrag = (event: ReactPointerEvent<HTMLImageElement>) => {
    if (!signature) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    const wrapper = sigWrapRef.current;
    if (!wrapper) return;
    const bounds = wrapper.getBoundingClientRect();
    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const startX = signature.x;
    const startY = signature.y;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startClientX) / Math.max(1, bounds.width);
      const dy = (moveEvent.clientY - startClientY) / Math.max(1, bounds.height);
      setSignature((current) => (current ? clampSignature({ ...current, x: startX + dx, y: startY + dy }) : current));
    };
    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  };

  const usable = isUsableQuad(quad, SCAN_MIN_QUAD_AREA.document);
  const filterOption = SCAN_FILTER_OPTIONS.find((option) => option.id === filter);

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-[#0d1418] text-white"
      role="dialog"
      aria-modal="true"
      aria-label="Adjust the page you just scanned"
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2.5 sm:px-5">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to the camera without changing this page"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/20 text-white/85 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ec9a4]"
        >
          <Icon name="x" className="h-5 w-5" />
        </button>
        <div className="min-w-0 text-center">
          <p className="truncate text-sm font-semibold text-white">Adjust page {pageNumber}</p>
          <p className="truncate text-[11px] text-white/55">
            {detecting
              ? "Finding the page edges…"
              : detected
                ? "Edges found — drag a corner if it is slightly off"
                : "Drag the four corners onto your page"}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-white/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/60">
          {IMAGE_LABEL[kind]}
        </span>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-3 py-4 sm:px-5">
        {error && (
          <p className="rounded-xl border border-[#ff9d94]/40 bg-[#ff9d94]/10 px-3.5 py-2.5 text-xs leading-relaxed text-[#ffb4ad]">
            {error}
          </p>
        )}
        {note && !detecting && (
          <p className="rounded-xl border border-[#f0c06a]/40 bg-[#f0c06a]/10 px-3.5 py-2.5 text-xs leading-relaxed text-[#f6d79a]">
            {note}
          </p>
        )}

        {detecting && (
          <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-3">
            <div className="flex items-center justify-between text-xs text-white/70">
              <span>{detectLabel ?? "Finding the page edges…"}</span>
              <span className="tabular-nums">{Math.round(detectProgress)}%</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#3ec9a4] transition-[width] duration-200"
                style={{ width: `${Math.max(4, Math.min(100, detectProgress))}%` }}
              />
            </div>
          </div>
        )}

        <QuadEditor quad={quad} tone="dark" disabled={detecting || saving} onChange={setQuad}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoUrl ?? undefined}
            alt="Your photo with the page outline drawn on it"
            className="block h-auto max-h-[46vh] w-auto max-w-full"
          />
        </QuadEditor>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={detecting || saving}
            onClick={() => {
              setDetecting(true);
              setDetectProgress(0);
              setError(null);
              void (async () => {
                try {
                  const found = await detectDocumentQuad(file, kind, "document", (value, label) => {
                    setDetectProgress(value);
                    if (label) setDetectLabel(label);
                  });
                  setQuad(found.quad);
                  setDetected(found.detected);
                  setNote(found.warning ?? null);
                } catch (err) {
                  if (!isCancelled(err)) {
                    setError(getErrorMessage(err, "The page outline could not be detected. Drag the corners by hand."));
                  }
                } finally {
                  setDetecting(false);
                  setDetectLabel(undefined);
                }
              })();
            }}
            className={cx(
              BUTTON_BASE,
              "border border-white/20 bg-white/5 px-3.5 py-2 text-xs text-white/85 hover:bg-white/10 disabled:opacity-50",
            )}
          >
            <Icon name="scan" className="h-3.5 w-3.5" />
            Detect edges again
          </button>
          <button
            type="button"
            disabled={detecting || saving}
            onClick={() => setQuad(insetQuad(0.05))}
            className={cx(
              BUTTON_BASE,
              "border border-white/20 bg-white/5 px-3.5 py-2 text-xs text-white/85 hover:bg-white/10 disabled:opacity-50",
            )}
          >
            Reset corners
          </button>
          <button
            type="button"
            disabled={detecting || saving}
            onClick={() =>
              setQuad({ topLeft: { x: 0, y: 0 }, topRight: { x: 1, y: 0 }, bottomRight: { x: 1, y: 1 }, bottomLeft: { x: 0, y: 1 } })
            }
            className={cx(
              BUTTON_BASE,
              "border border-white/20 bg-white/5 px-3.5 py-2 text-xs text-white/85 hover:bg-white/10 disabled:opacity-50",
            )}
          >
            Whole photo
          </button>
        </div>
        {!usable && (
          <p className="text-xs font-medium text-[#ff9d94]" role="alert">
            These corners cross over or are too close together — drag them to the corners of your page.
          </p>
        )}

        {/* Filter */}
        <section aria-label="Filter">
          <h2 className="text-[13px] font-semibold text-white">Filter</h2>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Scan filter">
            {SCAN_FILTER_OPTIONS.map((option) => {
              const active = filter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(option.id)}
                  className={cx(
                    "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3ec9a4]",
                    active
                      ? "border-[#1f9d78] bg-[#1f9d78] text-white"
                      : "border-white/15 bg-white/5 text-white/70 hover:border-white/35 hover:text-white",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          {filterOption && <p className="mt-2 text-xs leading-relaxed text-white/50">{filterOption.hint}</p>}
        </section>

        {/* Preview */}
        <section aria-label="Result preview" className="rounded-xl border border-white/10 bg-white/5 p-3">
          <div className="flex items-center justify-between text-xs font-semibold text-white/70">
            <span>Result preview</span>
            <span className="inline-flex items-center gap-1.5 font-normal tabular-nums text-white/45">
              {previewBusy && <Spinner className="h-3.5 w-3.5" />}
              {preview ? `${preview.width} × ${preview.height} px` : ""}
            </span>
          </div>
          <div className="mt-2 grid min-h-[130px] place-items-center overflow-hidden rounded-lg bg-white/5 p-2">
            {preview ? (
              <div ref={sigWrapRef} className="relative inline-block leading-none">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={preview.url}
                  alt="Preview of the corrected and enhanced page"
                  className="block h-auto max-h-56 w-auto max-w-full rounded shadow-card"
                />
                {signature && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={signature.image}
                    alt="Signature on the page — drag to move it"
                    draggable={false}
                    onPointerDown={beginSignatureDrag}
                    className="absolute cursor-move touch-none select-none"
                    style={{
                      left: `${signature.x * 100}%`,
                      top: `${signature.y * 100}%`,
                      width: `${signature.width * 100}%`,
                    }}
                  />
                )}
              </div>
            ) : (
              <p className="text-xs text-white/40">
                {previewBusy ? "Rendering the corrected page…" : "The corrected page will appear here."}
              </p>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-white/45">
            The preview is scaled for speed. The saved page keeps your photo&rsquo;s resolution (up to{" "}
            {SCAN_PAGE_EDGE.toLocaleString()} px on the longest side).
          </p>
          {rotation === 90 && (
            <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-[#1f9d78]/50 bg-[#1f9d78]/15 px-2.5 py-1 text-[11px] font-semibold text-[#7ee6c6]">
              <Icon name="rotateRight" className="h-3.5 w-3.5" />
              Turned upright — this shot was landscape
            </p>
          )}
        </section>

        {/* Watermark & signature */}
        <section aria-label="Watermark and signature" className="rounded-xl border border-white/10 bg-white/5 p-3">
          <h2 className="text-[13px] font-semibold text-white">Watermark &amp; signature</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-white/50">
            Stamped onto this page when you save it, and shown in the preview above.
          </p>

          <div className="mt-3">
            <label htmlFor="scan-watermark" className="text-xs font-semibold text-white/80">
              Watermark text
            </label>
            <input
              id="scan-watermark"
              type="text"
              maxLength={MAX_WATERMARK_LENGTH}
              value={watermark}
              onChange={(event) => setWatermark(event.target.value)}
              placeholder="e.g. Student Toolkit"
              className="mt-1.5 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-[#1f9d78]"
            />
            <p className="mt-1 text-[11px] text-white/40">
              Repeated diagonally across the page. Leave it empty for no watermark.
            </p>
          </div>

          <div className="mt-3 border-t border-white/10 pt-3">
            <span className="text-xs font-semibold text-white/80">Signature</span>
            <p className="mt-0.5 text-[11px] text-white/40">Sign in the box, then place it on the page.</p>
            <canvas
              ref={sigPadRef}
              width={320}
              height={110}
              role="img"
              aria-label="Signature drawing pad"
              className="mt-2 block h-[110px] w-full max-w-[320px] cursor-crosshair touch-none rounded-lg border border-white/20 bg-white"
              onPointerDown={(event) => {
                if (event.pointerType === "mouse" && event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                drawingRef.current = true;
                strokesRef.current.push([padPoint(event)]);
                redrawPad();
                setPadInk(true);
              }}
              onPointerMove={(event) => {
                if (!drawingRef.current) return;
                const stroke = strokesRef.current[strokesRef.current.length - 1];
                if (!stroke) return;
                stroke.push(padPoint(event));
                redrawPad();
              }}
              onPointerUp={() => {
                drawingRef.current = false;
              }}
              onPointerCancel={() => {
                drawingRef.current = false;
              }}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={useSignature}
                disabled={!padInk}
                className={cx(
                  BUTTON_BASE,
                  "bg-[#1f9d78] px-3.5 py-1.5 text-xs text-white hover:bg-[#178566] disabled:opacity-45",
                )}
              >
                {signature ? "Update signature" : "Use signature"}
              </button>
              <button
                type="button"
                onClick={clearPad}
                disabled={!padInk}
                className={cx(
                  BUTTON_BASE,
                  "border border-white/20 bg-white/5 px-3.5 py-1.5 text-xs text-white/85 hover:bg-white/10 disabled:opacity-45",
                )}
              >
                Clear pad
              </button>
              {signature && (
                <button
                  type="button"
                  onClick={() => setSignature(null)}
                  className={cx(
                    BUTTON_BASE,
                    "border border-[#ff9d94]/40 bg-[#ff9d94]/10 px-3.5 py-1.5 text-xs text-[#ffb4ad] hover:bg-[#ff9d94]/20",
                  )}
                >
                  Remove from page
                </button>
              )}
            </div>
          </div>

          {signature && (
            <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="scan-signature-size" className="font-semibold text-white/80">
                  Size
                </label>
                <span className="tabular-nums text-white/50">{Math.round(signature.width * 100)}% of the page</span>
              </div>
              <input
                id="scan-signature-size"
                type="range"
                min={10}
                max={60}
                step={1}
                value={Math.round(signature.width * 100)}
                style={{ accentColor: "#1f9d78" }}
                className="h-6 w-full cursor-pointer"
                onChange={(event) =>
                  setSignature((current) =>
                    current ? clampSignature({ ...current, width: Number(event.target.value) / 100 }) : current,
                  )
                }
              />
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Signature position">
                {SIGNATURE_CORNERS.map((corner) => {
                  const target = clampSignature({ ...signature, x: corner.x, y: corner.y });
                  const active =
                    Math.abs(signature.x - target.x) < 0.005 && Math.abs(signature.y - target.y) < 0.005;
                  return (
                    <button
                      key={corner.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setSignature((current) =>
                          current ? clampSignature({ ...current, x: corner.x, y: corner.y }) : current,
                        )
                      }
                      className={cx(
                        "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3ec9a4]",
                        active
                          ? "border-[#1f9d78] bg-[#1f9d78]/25 text-white"
                          : "border-white/15 bg-white/5 text-white/70 hover:border-white/35 hover:text-white",
                      )}
                    >
                      {corner.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-white/40">Drag the signature on the preview to place it exactly.</p>
            </div>
          )}
        </section>

        {/* Text recognition */}
        <section aria-label="Text recognition" className="rounded-xl border border-white/10 bg-white/5 p-3">
          <h2 className="text-[13px] font-semibold text-white">Recognize text</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-white/50">
            Reads the printed text on this corrected page — English, Bangla or both — with the OCR engine running
            entirely in this browser.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-full border border-white/20 bg-white/10 p-0.5 text-[11px] font-semibold"
              role="group"
              aria-label="OCR language"
            >
              {OCR_LANGUAGE_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={ocrLanguage === option.value}
                  onClick={() => setOcrLanguage(option.value)}
                  disabled={ocr.status === "running"}
                  className={cx(
                    "rounded-full px-2.5 py-1.5 transition disabled:opacity-60",
                    ocrLanguage === option.value
                      ? "bg-white text-[#0d1418]"
                      : "text-white/65 hover:text-white",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void runOcr()}
              disabled={ocr.status === "running" || detecting || saving}
              className={cx(BUTTON_BASE, "bg-[#1f9d78] px-4 py-2 text-xs text-white hover:bg-[#178566]")}
            >
              {ocr.status === "running" && <Spinner className="h-3.5 w-3.5" />}
              {ocr.status === "running" ? "Reading…" : "Recognize text"}
            </button>
            {ocr.status === "done" && !ocrOpen && (
              <button
                type="button"
                onClick={() => setOcrOpen(true)}
                className={cx(
                  BUTTON_BASE,
                  "border border-white/20 bg-white/5 px-3.5 py-2 text-xs text-white/85 hover:bg-white/10",
                )}
              >
                View recognized text
              </button>
            )}
          </div>
          {ocr.status === "error" && ocr.error && (
            <p className="mt-2 text-xs leading-relaxed text-[#ff9d94]" role="alert">
              {ocr.error}
            </p>
          )}
        </section>

        {/* Adjustments */}
        <details className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-3">
          <summary className="cursor-pointer list-none text-[13px] font-semibold text-white/85">
            Fine-tune brightness, contrast and sharpness
          </summary>
          <div className="mt-3 space-y-3">
            {ADJUSTMENTS.map((control) => {
              const value = adjust[control.key] ?? 0;
              return (
                <div key={control.key}>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor={`scan-adjust-${control.key}`} className="font-semibold text-white/80">
                      {control.label}
                    </label>
                    <span className="tabular-nums text-white/50">{value}</span>
                  </div>
                  <input
                    id={`scan-adjust-${control.key}`}
                    type="range"
                    min={control.min}
                    max={control.max}
                    step={1}
                    value={value}
                    style={{ accentColor: "#1f9d78" }}
                    className="h-6 w-full cursor-pointer"
                    onChange={(event) =>
                      setAdjust((current) => ({ ...current, [control.key]: Number(event.target.value) }))
                    }
                  />
                </div>
              );
            })}
            <button
              type="button"
              className="text-xs font-semibold text-[#7ee6c6] underline decoration-[#7ee6c6]/30 underline-offset-2"
              onClick={() => setAdjust({})}
            >
              Reset adjustments
            </button>
          </div>
        </details>
      </div>

      <footer className="border-t border-white/10 px-3 py-3 sm:px-5">
        <div className="mx-auto flex max-w-3xl items-center gap-2.5">
          <button
            type="button"
            onClick={onRetake}
            disabled={saving}
            className={cx(
              BUTTON_BASE,
              "border border-white/20 bg-white/5 px-4 py-2.5 text-white/85 hover:bg-white/10",
            )}
          >
            <Icon name="swap" className="h-4 w-4" />
            Retake
          </button>
          <button
            type="button"
            onClick={() =>
              onSave({
                quad,
                filter,
                adjust,
                detected,
                note,
                marks: { watermark: normalizeWatermark(watermark), signature },
              })
            }
            disabled={saving || detecting || !usable}
            className={cx(BUTTON_BASE, "flex-1 bg-[#1f9d78] px-5 py-2.5 text-white hover:bg-[#178566]")}
          >
            {saving && <Spinner className="h-4 w-4" />}
            {saving ? "Saving the page…" : "Save page"}
          </button>
        </div>
      </footer>

      {/* Recognized text — opens over the crop screen, CamScanner-style */}
      {ocrOpen && (
        <div
          className="fixed inset-0 z-[80] flex flex-col bg-[#0d1418] text-white"
          role="dialog"
          aria-modal="true"
          aria-label="Recognized text"
        >
          <header className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2.5 sm:px-5">
            <button
              type="button"
              onClick={closeOcr}
              aria-label="Back to the page"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/20 text-white/85 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ec9a4]"
            >
              <Icon name="x" className="h-5 w-5" />
            </button>
            <div className="min-w-0 text-center">
              <p className="truncate text-sm font-semibold text-white">Recognized text</p>
              <p className="truncate text-[11px] text-white/55">
                Page {pageNumber} ·{" "}
                {OCR_LANGUAGE_OPTIONS.find((option) => option.value === ocrLanguage)?.label}
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-white/15 px-2.5 py-1 text-[10px] font-semibold tabular-nums text-white/60">
              {ocr.confidence !== null ? `${ocr.confidence}%` : "—"}
            </span>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto px-3 py-4 sm:px-5">
            {ocr.status === "running" && (
              <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                <div className="flex items-center justify-between text-xs text-white/70">
                  <span>{ocr.label || "Processing…"}</span>
                  <span className="tabular-nums">{Math.round(ocr.progress)}%</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#3ec9a4] transition-[width] duration-200"
                    style={{ width: `${Math.max(4, Math.min(100, ocr.progress))}%` }}
                  />
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-white/45">
                  The first run fetches the language model from this site and caches it in your browser; later runs
                  start much faster.
                </p>
              </div>
            )}

            {ocr.status === "error" && (
              <div className="rounded-xl border border-[#ff9d94]/40 bg-[#ff9d94]/10 p-3.5">
                <p className="text-xs leading-relaxed text-[#ffb4ad]" role="alert">
                  {ocr.error}
                </p>
                <button
                  type="button"
                  onClick={() => void runOcr()}
                  className={cx(BUTTON_BASE, "mt-3 bg-[#1f9d78] px-4 py-2 text-xs text-white hover:bg-[#178566]")}
                >
                  Try again
                </button>
              </div>
            )}

            {ocr.status === "done" && (
              <>
                <div className="flex items-center justify-between text-[11px] text-white/50">
                  <span>
                    {wordCount} words
                    {ocr.confidence !== null ? ` · estimated confidence ${ocr.confidence}%` : ""}
                  </span>
                  <span className="tabular-nums">{ocr.text.length} characters</span>
                </div>
                <textarea
                  aria-label="Recognized text"
                  rows={16}
                  value={ocr.text}
                  onChange={(event) => setOcr((current) => ({ ...current, text: event.target.value }))}
                  placeholder="No text was found on this page. Try a sharper photo, more light, or a different filter."
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-3 text-sm leading-relaxed text-white outline-none transition focus:border-[#1f9d78]"
                />
                <p className="text-[11px] leading-relaxed text-white/45">
                  Automatic reading can misread handwriting, blurry photos and decorative fonts — proofread it before
                  you use it.
                </p>
              </>
            )}
          </div>

          <footer className="border-t border-white/10 px-3 py-3 sm:px-5">
            <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void copyOcrText()}
                disabled={!ocr.text}
                className={cx(
                  BUTTON_BASE,
                  "border border-white/20 bg-white/5 px-4 py-2.5 text-xs text-white/85 hover:bg-white/10 disabled:opacity-45",
                )}
              >
                <Icon name="copy" className="h-4 w-4" />
                {copied ? "Copied" : "Copy"}
              </button>
              <button
                type="button"
                onClick={() => downloadText(ocr.text, `scan-page-${pageNumber}-ocr.txt`)}
                disabled={!ocr.text}
                className={cx(
                  BUTTON_BASE,
                  "border border-white/20 bg-white/5 px-4 py-2.5 text-xs text-white/85 hover:bg-white/10 disabled:opacity-45",
                )}
              >
                <Icon name="download" className="h-4 w-4" />
                .txt
              </button>
              <button
                type="button"
                onClick={() => void runOcr()}
                disabled={ocr.status === "running"}
                className={cx(BUTTON_BASE, "ml-auto bg-[#1f9d78] px-4 py-2.5 text-xs text-white hover:bg-[#178566]")}
              >
                {ocr.status === "running" ? "Reading…" : "Read again"}
              </button>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
}
