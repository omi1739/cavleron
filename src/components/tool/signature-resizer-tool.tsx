"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Field, ProgressBar, Segmented, Spinner, Toggle } from "@/components/ui";
import { Icon } from "@/components/icons";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { IMAGE_LABEL, inspectImage, validateImageFile, type ImageKind } from "@/lib/files";
import { FORMAT_EXTENSION, FORMAT_LABEL, type OutputFormat } from "@/lib/image/types";
import { MAX_OUTPUT_PIXELS, clampNumber } from "@/lib/image/math";
import { cancelImageProcessing, processImage, type ProcessImageOptions, type ProcessedImage } from "@/lib/image/client";
import { formatBytes, formatDimension, parsePositiveNumber, parseSizeToBytes, replaceExtension, stripExtension } from "@/lib/format";
import { useObjectUrl } from "@/lib/hooks/use-object-url";

const ACCEPT = "image/jpeg,image/png,.jpg,.jpeg,.png";
const PREVIEW_MAX = 760;

/** Generic form boxes — not tied to any specific application's rules. */
const PRESETS: Array<{ label: string; width: number; height: number }> = [
  { label: "Small box — 200 × 80 px", width: 200, height: 80 },
  { label: "Form box — 300 × 100 px", width: 300, height: 100 },
  { label: "Form box — 400 × 150 px", width: 400, height: 150 },
  { label: "Wide box — 600 × 200 px", width: 600, height: 200 },
];

interface SourceState {
  file: File;
  kind: ImageKind;
  name: string;
  size: number;
  width: number;
  height: number;
}

interface PreviewJob {
  file: File;
  kind: ImageKind;
  options: ProcessImageOptions;
}

export function SignatureResizerTool() {
  const [source, setSource] = useState<SourceState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [mode, setMode] = useState<"transparent" | "white">("white");
  const [strength, setStrength] = useState(60);
  const [autoCrop, setAutoCrop] = useState(true);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);

  const [widthInput, setWidthInput] = useState("");
  const [heightInput, setHeightInput] = useState("");
  const [lockAspect, setLockAspect] = useState(true);

  const [format, setFormat] = useState<OutputFormat>("png");
  const [quality, setQuality] = useState(90);
  const [background, setBackground] = useState("#ffffff");
  const [targetEnabled, setTargetEnabled] = useState(false);
  const [targetValue, setTargetValue] = useState("100");
  const [targetUnit, setTargetUnit] = useState<"KB" | "MB">("KB");

  const [preview, setPreview] = useState<ProcessedImage | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const previewUrl = useObjectUrl(preview?.blob ?? null);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ProcessedImage | null>(null);
  const [resultSignature, setResultSignature] = useState<string | null>(null);
  const resultUrl = useObjectUrl(result?.blob ?? null);

  const sizeEditedRef = useRef(false);
  const previewJobRef = useRef<PreviewJob | null>(null);
  const previewBusyRef = useRef(false);
  const previewPendingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ── Live preview (latest settings win) ─────────────────────────────── */

  const flushPreview = async () => {
    if (previewBusyRef.current) {
      previewPendingRef.current = true;
      return;
    }
    previewBusyRef.current = true;
    setPreviewBusy(true);
    try {
      while (previewPendingRef.current) {
        previewPendingRef.current = false;
        const job = previewJobRef.current;
        if (!job) break;
        try {
          const processed = await processImage(job.file, job.kind, job.options);
          if (previewJobRef.current === job) {
            setPreview(processed);
            setPreviewError(null);
            if (!sizeEditedRef.current) {
              setWidthInput(String(processed.preparedWidth));
              setHeightInput(String(processed.preparedHeight));
            }
          }
        } catch (err) {
          const cancelled = err instanceof Error && (err as { code?: string }).code === "cancelled";
          if (!cancelled && previewJobRef.current === job) {
            setPreviewError(getErrorMessage(err, "The preview could not be generated."));
          }
        }
      }
    } finally {
      previewBusyRef.current = false;
      setPreviewBusy(false);
    }
  };

  useEffect(() => {
    if (!source) return;
    previewJobRef.current = {
      file: source.file,
      kind: source.kind,
      options: {
        clean: { mode, strength, autoCrop },
        adjust: { brightness, contrast },
        output: { format: "png" },
        maxWidth: PREVIEW_MAX,
        maxHeight: PREVIEW_MAX,
      },
    };
    previewPendingRef.current = true;
    const timer = window.setTimeout(() => {
      void flushPreview();
    }, 170);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, mode, strength, autoCrop, brightness, contrast]);

  // Stop caring about in-flight previews when the tool unmounts.
  useEffect(() => {
    return () => {
      previewJobRef.current = null;
    };
  }, []);

  /* ── Derived values ─────────────────────────────────────────────────── */

  const cleanedDims = useMemo(() => {
    if (preview) return { width: preview.preparedWidth, height: preview.preparedHeight };
    if (source) return { width: source.width, height: source.height };
    return null;
  }, [preview, source]);

  const parsedWidth = parsePositiveNumber(widthInput, 12000);
  const parsedHeight = parsePositiveNumber(heightInput, 12000);

  const dimsError = useMemo(() => {
    if (widthInput.trim() !== "" && parsedWidth === null) return "Width must be a whole number between 1 and 12,000 px.";
    if (heightInput.trim() !== "" && parsedHeight === null) return "Height must be a whole number between 1 and 12,000 px.";
    if (parsedWidth !== null && parsedHeight !== null && parsedWidth * parsedHeight > MAX_OUTPUT_PIXELS) {
      return "Those dimensions are too large to process on this device. Try smaller values.";
    }
    return null;
  }, [widthInput, heightInput, parsedWidth, parsedHeight]);

  const targetBytes = useMemo(() => {
    if (!targetEnabled) return null;
    return parseSizeToBytes(targetValue, targetUnit);
  }, [targetEnabled, targetValue, targetUnit]);

  const targetError = targetEnabled && targetBytes === null ? "Enter a target size greater than zero." : null;

  const resetResult = () => {
    setResult(null);
    setResultSignature(null);
  };

  const loadFile = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const validated = await validateImageFile(file, { allowed: ["jpeg", "png"], label: "signature" });
      const info = await inspectImage(file, validated.kind);

      previewJobRef.current = null;
      previewPendingRef.current = false;
      setPreview(null);
      setPreviewError(null);
      setMode("white");
      setStrength(60);
      setAutoCrop(true);
      setBrightness(0);
      setContrast(0);
      setLockAspect(true);
      setFormat("png");
      setQuality(90);
      setBackground("#ffffff");
      setTargetEnabled(false);
      setTargetValue("100");
      setTargetUnit("KB");
      sizeEditedRef.current = false;
      setWidthInput(String(info.width));
      setHeightInput(String(info.height));
      resetResult();

      // Set the source last so the preview effect runs with the reset settings.
      setSource({
        file,
        kind: validated.kind,
        name: file.name,
        size: file.size,
        width: info.width,
        height: info.height,
      });
    } catch (err) {
      setError(getErrorMessage(err, "This image could not be opened. Please try another file."));
    } finally {
      setLoading(false);
    }
  };

  const syncLockedHeight = (widthValue: string, dims = cleanedDims) => {
    if (!lockAspect || !dims) return;
    const width = parsePositiveNumber(widthValue, 12000);
    if (width === null) return;
    setHeightInput(String(clampNumber(Math.round((width * dims.height) / dims.width), 1, 12000)));
  };

  const onWidthChange = (value: string) => {
    sizeEditedRef.current = true;
    setWidthInput(value);
    syncLockedHeight(value);
    resetResult();
  };

  const onHeightChange = (value: string) => {
    sizeEditedRef.current = true;
    setHeightInput(value);
    if (lockAspect && cleanedDims) {
      const height = parsePositiveNumber(value, 12000);
      if (height !== null) {
        setWidthInput(String(clampNumber(Math.round((height * cleanedDims.width) / cleanedDims.height), 1, 12000)));
      }
    }
    resetResult();
  };

  const onLockChange = (locked: boolean) => {
    setLockAspect(locked);
    if (locked) syncLockedHeight(widthInput);
  };

  const useCleanedSize = () => {
    if (!preview) return;
    sizeEditedRef.current = false;
    setWidthInput(String(preview.preparedWidth));
    setHeightInput(String(preview.preparedHeight));
    resetResult();
  };

  const resetAdjustments = () => {
    setBrightness(0);
    setContrast(0);
    resetResult();
  };

  const currentSignature = useMemo(() => {
    if (!source) return "";
    return JSON.stringify({
      name: source.name,
      size: source.size,
      mode,
      strength,
      autoCrop,
      brightness,
      contrast,
      widthInput,
      heightInput,
      format,
      quality: format === "png" || targetEnabled ? null : quality,
      background: format === "jpeg" ? background : null,
      targetEnabled,
      targetUnit,
      targetValue: targetEnabled ? targetValue : null,
    });
  }, [
    source,
    mode,
    strength,
    autoCrop,
    brightness,
    contrast,
    widthInput,
    heightInput,
    format,
    quality,
    background,
    targetEnabled,
    targetValue,
    targetUnit,
  ]);

  const resultOutdated = Boolean(result) && resultSignature !== currentSignature;

  const handleProcess = async () => {
    if (!source || parsedWidth === null || parsedHeight === null || dimsError || targetError) return;
    resetResult();
    setError(null);
    setProcessing(true);
    setProgress(0);
    const signatureAtStart = currentSignature;
    try {
      const processed = await processImage(
        source.file,
        source.kind,
        {
          clean: { mode, strength, autoCrop },
          adjust: { brightness, contrast },
          resize: { width: parsedWidth, height: parsedHeight },
          background: format === "jpeg" ? background : null,
          output: { format, quality: quality / 100 },
          targetBytes: targetEnabled ? targetBytes : null,
        },
        setProgress,
      );
      setResult(processed);
      setResultSignature(signatureAtStart);
    } catch (err) {
      const cancelled = err instanceof Error && (err as { code?: string }).code === "cancelled";
      if (!cancelled) setError(getErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  };

  const downloadName = useMemo(() => {
    if (!source || !result) return "";
    return `${stripExtension(source.name)}-signature.${FORMAT_EXTENSION[result.format]}`;
  }, [source, result]);

  const handleDownload = () => {
    if (!result || !downloadName) return;
    downloadBlob(result.blob, downloadName);
  };

  const startOver = () => {
    cancelImageProcessing();
    previewJobRef.current = null;
    previewPendingRef.current = false;
    setSource(null);
    setPreview(null);
    setPreviewError(null);
    resetResult();
    setError(null);
    setProcessing(false);
  };

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) void loadFile(picked);
        }}
      />

      {error && (
        <Alert tone="error" title="Could not finish that">
          {error}
        </Alert>
      )}

      {!source && (
        <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
          <FileDropzone
            accept={ACCEPT}
            onFiles={(files) => {
              if (files[0]) void loadFile(files[0]);
            }}
            title={loading ? "Opening image…" : "Drop a signature photo here, or tap to choose one"}
            hint="JPG or PNG · up to 50 MB · a clear photo or scan on light paper works best"
            icon="signature"
            disabled={loading}
          />
          <ul className="mt-4 grid gap-2 text-sm text-ink-soft sm:grid-cols-3">
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Removes grey paper background
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Transparent or pure white output
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Auto-crops and resizes for forms
            </li>
          </ul>
        </div>
      )}

      {source && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:items-start">
          {/* ── Controls ─────────────────────────────────────────────── */}
          <section aria-label="Signature settings" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink" title={source.name}>
                  {source.name}
                </p>
                <p className="mt-0.5 text-xs text-ink-faint">
                  {formatDimension(source.width, source.height)} · {formatBytes(source.size)} · {IMAGE_LABEL[source.kind]}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon="swap"
                disabled={processing}
                onClick={() => fileInputRef.current?.click()}
              >
                Change image
              </Button>
            </div>

            <div className="mt-5 space-y-6">
              {/* Cleanup */}
              <div>
                <h2 className="text-[13px] font-semibold text-ink">Background cleanup</h2>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Segmented
                    ariaLabel="Background mode"
                    value={mode}
                    onChange={(value) => {
                      setMode(value);
                      resetResult();
                    }}
                    options={[
                      { value: "white", label: "White background" },
                      { value: "transparent", label: "Transparent" },
                    ]}
                  />
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-[13px]">
                    <label htmlFor="sig-strength" className="font-semibold text-ink">
                      Cleanup strength
                    </label>
                    <span className="font-mono text-xs text-ink-soft tabular-nums">{strength}%</span>
                  </div>
                  <input
                    id="sig-strength"
                    className="range mt-1"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={strength}
                    onChange={(event) => {
                      setStrength(Number(event.target.value));
                      resetResult();
                    }}
                  />
                  <p className="text-xs leading-relaxed text-ink-faint">
                    Higher values remove more grey and shadows from the paper but can thin out light pen strokes.
                  </p>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <Toggle
                    id="sig-autocrop"
                    checked={autoCrop}
                    onChange={(checked) => {
                      setAutoCrop(checked);
                      resetResult();
                    }}
                    label="Auto-crop around the signature"
                  />
                </div>
              </div>

              {/* Fine tuning */}
              <div className="border-t border-line pt-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[13px] font-semibold text-ink">Ink adjustments</h2>
                  {(brightness !== 0 || contrast !== 0) && (
                    <button
                      type="button"
                      className="text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2"
                      onClick={resetAdjustments}
                    >
                      Reset adjustments
                    </button>
                  )}
                </div>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="sig-brightness" className="font-semibold text-ink-soft">
                        Brightness
                      </label>
                      <span className="font-mono text-ink-faint tabular-nums">
                        {brightness > 0 ? `+${brightness}` : brightness}
                      </span>
                    </div>
                    <input
                      id="sig-brightness"
                      className="range"
                      type="range"
                      min={-50}
                      max={50}
                      step={1}
                      value={brightness}
                      onChange={(event) => {
                        setBrightness(Number(event.target.value));
                        resetResult();
                      }}
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="sig-contrast" className="font-semibold text-ink-soft">
                        Contrast
                      </label>
                      <span className="font-mono text-ink-faint tabular-nums">
                        {contrast > 0 ? `+${contrast}` : contrast}
                      </span>
                    </div>
                    <input
                      id="sig-contrast"
                      className="range"
                      type="range"
                      min={-50}
                      max={50}
                      step={1}
                      value={contrast}
                      onChange={(event) => {
                        setContrast(Number(event.target.value));
                        resetResult();
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Output size */}
              <div className="border-t border-line pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[13px] font-semibold text-ink">Output size</h2>
                  {preview && sizeEditedRef.current && (
                    <button
                      type="button"
                      className="text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2"
                      onClick={useCleanedSize}
                    >
                      Use cleaned size ({preview.preparedWidth} × {preview.preparedHeight})
                    </button>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                  <Field label="Width (px)" htmlFor="sig-width">
                    <input
                      id="sig-width"
                      className="input-base tabular-nums"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={12000}
                      value={widthInput}
                      onChange={(event) => onWidthChange(event.target.value)}
                    />
                  </Field>
                  <span className="pb-2.5 text-ink-faint" aria-hidden="true">
                    ×
                  </span>
                  <Field label="Height (px)" htmlFor="sig-height">
                    <input
                      id="sig-height"
                      className="input-base tabular-nums"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={12000}
                      value={heightInput}
                      onChange={(event) => onHeightChange(event.target.value)}
                    />
                  </Field>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <Toggle id="sig-lock" checked={lockAspect} onChange={onLockChange} label="Keep aspect ratio" />
                  <select
                    aria-label="Signature size presets"
                    className="input-base h-9 w-auto max-w-[220px] py-1 text-xs"
                    value=""
                    onChange={(event) => {
                      const preset = PRESETS.find((item) => item.label === event.target.value);
                      if (!preset) return;
                      sizeEditedRef.current = true;
                      setLockAspect(false);
                      setWidthInput(String(preset.width));
                      setHeightInput(String(preset.height));
                      resetResult();
                    }}
                  >
                    <option value="">Common boxes…</option>
                    {PRESETS.map((preset) => (
                      <option key={preset.label} value={preset.label}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                  Box sizes are generic helpers, not official requirements. With auto-crop on, the cleaned
                  signature&rsquo;s shape is known once the preview updates; choosing a preset fits it into that exact box.
                </p>
                {dimsError && (
                  <p className="mt-2 text-xs font-medium text-danger" role="alert">
                    {dimsError}
                  </p>
                )}
              </div>

              {/* Format */}
              <div className="border-t border-line pt-5">
                <h2 className="text-[13px] font-semibold text-ink">File format</h2>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Segmented
                    ariaLabel="Output format"
                    value={format}
                    onChange={(value) => {
                      setFormat(value);
                      resetResult();
                    }}
                    options={[
                      { value: "png", label: "PNG" },
                      { value: "jpeg", label: "JPG" },
                      { value: "webp", label: "WebP" },
                    ]}
                  />
                  {format !== "png" && !targetEnabled && (
                    <div className="flex min-w-[190px] flex-1 items-center gap-2.5">
                      <label htmlFor="sig-quality" className="whitespace-nowrap text-xs font-medium text-ink-soft">
                        Quality <span className="font-semibold text-ink tabular-nums">{quality}%</span>
                      </label>
                      <input
                        id="sig-quality"
                        className="range"
                        type="range"
                        min={30}
                        max={100}
                        step={1}
                        value={quality}
                        onChange={(event) => {
                          setQuality(Number(event.target.value));
                          resetResult();
                        }}
                      />
                    </div>
                  )}
                </div>
                {format === "jpeg" && mode === "transparent" && (
                  <p className="mt-2 text-xs leading-relaxed text-accent-deep">
                    JPG cannot store transparent areas — they will be filled with the colour below. Choose PNG or WebP to
                    keep transparency.
                  </p>
                )}
                {format === "jpeg" && (
                  <div className="mt-2.5 flex items-center gap-2.5 text-xs text-ink-soft">
                    <label htmlFor="sig-bg" className="font-medium">
                      Transparency fill
                    </label>
                    <input
                      id="sig-bg"
                      type="color"
                      value={background}
                      onChange={(event) => {
                        setBackground(event.target.value);
                        resetResult();
                      }}
                      className="h-7 w-9 cursor-pointer rounded border border-line-strong bg-card p-0.5"
                      aria-label="Fill colour for transparent areas"
                    />
                    <span className="font-mono text-[11px] text-ink-faint">{background}</span>
                  </div>
                )}
                <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                  PNG keeps transparency and is lossless. Use JPG only when a form demands it.
                </p>

                <div className="mt-4 rounded-xl border border-line bg-paper/70 p-3.5">
                  <Toggle
                    id="sig-target"
                    checked={targetEnabled}
                    onChange={(checked) => {
                      setTargetEnabled(checked);
                      resetResult();
                    }}
                    label="Limit file size (e.g. 100 KB)"
                  />
                  {targetEnabled && (
                    <div className="mt-3">
                      <div className="flex max-w-[240px] items-center gap-2">
                        <input
                          id="sig-target-value"
                          aria-label="Target file size"
                          className="input-base tabular-nums"
                          type="number"
                          inputMode="decimal"
                          min={1}
                          step="any"
                          value={targetValue}
                          onChange={(event) => {
                            setTargetValue(event.target.value);
                            resetResult();
                          }}
                        />
                        <select
                          aria-label="Target size unit"
                          className="input-base w-auto"
                          value={targetUnit}
                          onChange={(event) => {
                            setTargetUnit(event.target.value as "KB" | "MB");
                            resetResult();
                          }}
                        >
                          <option value="KB">KB</option>
                          <option value="MB">MB</option>
                        </select>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                        {format === "png"
                          ? "PNG has no quality setting, so the tool will reduce the pixel dimensions if the file is still too large."
                          : "The tool searches for the highest quality (and, if needed, a smaller size) that fits."}{" "}
                        The result card tells you whether the target was met.
                      </p>
                      {targetError && (
                        <p className="mt-1.5 text-xs font-medium text-danger" role="alert">
                          {targetError}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Action */}
              <div className="border-t border-line pt-5">
                {processing ? (
                  <div className="space-y-2.5">
                    <ProgressBar value={progress} label="Cleaning & resizing signature…" />
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="x"
                      onClick={() => {
                        cancelImageProcessing();
                        setProcessing(false);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      size="lg"
                      icon="signature"
                      onClick={handleProcess}
                      disabled={parsedWidth === null || parsedHeight === null || Boolean(dimsError) || Boolean(targetError)}
                    >
                      Clean &amp; prepare download
                    </Button>
                    <Button variant="ghost" icon="x" onClick={startOver}>
                      Start over
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ── Live preview & result ────────────────────────────────── */}
          <div className="space-y-4">
            <section aria-label="Cleaned preview" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[13px] font-semibold text-ink">Live preview</h2>
                <div className="flex items-center gap-2 text-xs text-ink-faint">
                  {previewBusy && (
                    <span className="inline-flex items-center gap-1.5 text-ink-soft">
                      <Spinner className="h-3.5 w-3.5" />
                      Updating…
                    </span>
                  )}
                  {cleanedDims && (
                    <span className="tabular-nums">{formatDimension(cleanedDims.width, cleanedDims.height)}</span>
                  )}
                </div>
              </div>

              <div
                className={`flex min-h-[200px] items-center justify-center rounded-xl border border-line p-4 ${
                  mode === "transparent" ? "checkerboard" : "bg-white"
                }`}
              >
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt="Signature preview after background cleanup"
                    className="h-auto max-h-[300px] w-auto max-w-full object-contain"
                  />
                ) : previewBusy ? (
                  <span className="inline-flex items-center gap-2 rounded-lg bg-card/90 px-3 py-2 text-xs font-medium text-ink-soft shadow-card">
                    <Spinner className="h-4 w-4 text-brand" />
                    Cleaning preview…
                  </span>
                ) : previewError ? (
                  <span className="text-xs text-danger">Preview unavailable</span>
                ) : (
                  <span className="text-xs text-ink-faint">Preview will appear here.</span>
                )}
              </div>

              {previewError ? (
                <Alert tone="error" className="mt-3">
                  {previewError}
                </Alert>
              ) : (
                <p className="mt-3 text-xs leading-relaxed text-ink-faint">
                  {mode === "transparent"
                    ? "The checkerboard shows transparent areas. "
                    : "The preview shows the result on a white background. "}
                  {autoCrop
                    ? "Auto-crop trims the empty paper around the ink. "
                    : "Auto-crop is off, so the full image area is kept. "}
                  Previews are scaled down for speed; your download uses full quality.
                </p>
              )}
            </section>

            {result && resultUrl && (
              <section
                aria-label="Result"
                className="animate-fade-up rounded-3xl border border-ok/30 bg-card p-4 shadow-card sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-ok-soft text-ok">
                      <Icon name="check" className="h-3.5 w-3.5" />
                    </span>
                    Your cleaned signature is ready
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {targetEnabled && (
                      <Badge tone={result.targetMet ? "ok" : "danger"}>
                        {result.targetMet ? "Target met" : "Target not met"}
                      </Badge>
                    )}
                    <Badge tone="ok">{FORMAT_LABEL[result.format]}</Badge>
                  </div>
                </div>

                <div className="mt-4 flex justify-center rounded-xl border border-line bg-paper-deep/40 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resultUrl}
                    alt="Cleaned signature result"
                    className={`h-auto max-h-[220px] w-auto max-w-full rounded-lg object-contain ${
                      result.format === "jpeg" || mode === "white" ? "bg-white" : "checkerboard"
                    }`}
                  />
                </div>

                <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-paper px-2 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Output</dt>
                    <dd className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                      {result.width} × {result.height}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-paper px-2 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">File size</dt>
                    <dd className="mt-0.5 text-sm font-bold tabular-nums text-ink">{formatBytes(result.size)}</dd>
                  </div>
                  <div className="rounded-lg bg-paper px-2 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Original</dt>
                    <dd className="mt-0.5 text-sm font-bold tabular-nums text-ink">{formatBytes(source.size)}</dd>
                  </div>
                </dl>

                {result.warnings.length > 0 && (
                  <Alert tone={result.targetMet ? "info" : "warning"} className="mt-3">
                    <ul className="space-y-1">
                      {result.warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                  </Alert>
                )}

                {result.size > source.size && (
                  <p className="mt-3 text-xs leading-relaxed text-accent-deep">
                    The result is larger than your original file. That is normal after cleanup or when switching to a
                    lossless format — turn on a target file size or choose JPG/WebP if a form has a limit.
                  </p>
                )}

                {resultOutdated && (
                  <Alert tone="warning" className="mt-3">
                    You changed a setting after this result was made. Download it now, or choose{" "}
                    <strong className="font-semibold">Clean &amp; prepare download</strong> again to apply the changes.
                  </Alert>
                )}

                <div className="mt-4">
                  <Button size="lg" icon="download" onClick={handleDownload} disabled={processing}>
                    Download {downloadName}
                  </Button>
                </div>
              </section>
            )}

            {!result && !processing && (
              <div className="rounded-2xl border border-dashed border-line-strong bg-card/50 p-4 text-xs leading-relaxed text-ink-faint">
                Tune the cleanup above, then choose{" "}
                <strong className="font-semibold text-ink-soft">Clean &amp; prepare download</strong>. You will see the
                exact output size and file size before saving. Your signature is processed on this device.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
