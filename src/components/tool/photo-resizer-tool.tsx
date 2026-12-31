"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Field, ProgressBar, Segmented, Spinner, Toggle } from "@/components/ui";
import { Icon } from "@/components/icons";
import { CropBox } from "@/components/tool/crop-box";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { OrientedPreviewCanvas } from "@/components/tool/oriented-preview";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { IMAGE_LABEL, inspectImage, validateImageFile, type ImageKind } from "@/lib/files";
import {
  FORMAT_EXTENSION,
  FORMAT_LABEL,
  type CropArea,
  type OutputFormat,
} from "@/lib/image/types";
import {
  MAX_OUTPUT_PIXELS,
  normalizeAngle,
  percentToSize,
  rotatedBounds,
} from "@/lib/image/math";
import { cancelImageProcessing, processImage, type ProcessedImage } from "@/lib/image/client";
import { formatBytes, formatDimension, parsePositiveNumber, replaceExtension, stripExtension } from "@/lib/format";
import { useObjectUrl } from "@/lib/hooks/use-object-url";

const ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
const DEFAULT_CROP: CropArea = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };

/** Generic dimension presets — deliberately not tied to any official requirement. */
const PRESETS: Array<{ label: string; width: number; height: number }> = [
  { label: "Profile photo — 600 × 600 px", width: 600, height: 600 },
  { label: "Square HD — 1080 × 1080 px", width: 1080, height: 1080 },
  { label: "Story / status — 1080 × 1920 px", width: 1080, height: 1920 },
  { label: "A4 at 150 DPI — 1240 × 1754 px", width: 1240, height: 1754 },
  { label: "Photo print 4 × 6 in at 300 DPI — 1200 × 1800 px", width: 1200, height: 1800 },
  { label: "Passport-style 35 × 45 mm at 300 DPI — 413 × 531 px", width: 413, height: 531 },
];

type ResizeMode = "dimensions" | "width" | "height" | "percent";
type ResizeUnit = "px" | "cm" | "mm" | "in";

function toPixels(value: number, unit: ResizeUnit, dpi: number): number {
  if (unit === "px") return Math.round(value);
  if (unit === "in") return Math.round(value * dpi);
  if (unit === "cm") return Math.round((value / 2.54) * dpi);
  return Math.round((value / 25.4) * dpi);
}

function fromPixels(pixels: number, unit: ResizeUnit, dpi: number): string {
  if (unit === "px") return String(Math.round(pixels));
  const raw =
    unit === "in" ? pixels / dpi : unit === "cm" ? (pixels / dpi) * 2.54 : (pixels / dpi) * 25.4;
  return String(Math.round(raw * 100) / 100);
}

function parseUnitValue(raw: string): number | null {
  const value = Number(raw.trim());
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

interface SourceState {
  file: File;
  kind: ImageKind;
  name: string;
  size: number;
  width: number;
  height: number;
}

export function PhotoResizerTool() {
  const [source, setSource] = useState<SourceState | null>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rotate, setRotate] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [cropEnabled, setCropEnabled] = useState(false);
  const [crop, setCrop] = useState<CropArea>(DEFAULT_CROP);

  const [mode, setMode] = useState<ResizeMode>("dimensions");
  const [unit, setUnit] = useState<ResizeUnit>("px");
  const [dpi, setDpi] = useState(300);
  const [widthInput, setWidthInput] = useState("");
  const [heightInput, setHeightInput] = useState("");
  const [percentInput, setPercentInput] = useState("100");
  const [lockAspect, setLockAspect] = useState(true);

  const [format, setFormat] = useState<OutputFormat>("jpeg");
  const [quality, setQuality] = useState(90);
  const [background, setBackground] = useState("#ffffff");

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ProcessedImage | null>(null);
  const [resultSignature, setResultSignature] = useState<string | null>(null);
  const resultUrl = useObjectUrl(result?.blob ?? null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const oriented = useMemo(
    () => (source ? rotatedBounds(source.width, source.height, rotate) : null),
    [source, rotate],
  );

  const croppedDims = useMemo(() => {
    if (!oriented) return null;
    if (!cropEnabled) return { width: oriented.width, height: oriented.height };
    return {
      width: Math.max(1, Math.round(oriented.width * crop.width)),
      height: Math.max(1, Math.round(oriented.height * crop.height)),
    };
  }, [oriented, cropEnabled, crop]);

  const safeDpi = Number.isFinite(dpi) && dpi >= 1 ? Math.min(2400, dpi) : 300;
  const rawWidthVal = parseUnitValue(widthInput);
  const rawHeightVal = parseUnitValue(heightInput);
  const parsedWidth = rawWidthVal !== null ? toPixels(rawWidthVal, unit, safeDpi) : null;
  const parsedHeight = rawHeightVal !== null ? toPixels(rawHeightVal, unit, safeDpi) : null;
  const parsedPercent = parsePositiveNumber(percentInput, 1000);

  const outputDims = useMemo(() => {
    if (!croppedDims) return null;
    if (mode === "dimensions") {
      if (parsedWidth === null || parsedHeight === null) return null;
      return { width: Math.max(1, parsedWidth), height: Math.max(1, parsedHeight) };
    }
    if (mode === "width") {
      if (parsedWidth === null) return null;
      const w = Math.max(1, parsedWidth);
      const h = Math.max(1, Math.round((w * croppedDims.height) / croppedDims.width));
      return { width: w, height: h };
    }
    if (mode === "height") {
      if (parsedHeight === null) return null;
      const h = Math.max(1, parsedHeight);
      const w = Math.max(1, Math.round((h * croppedDims.width) / croppedDims.height));
      return { width: w, height: h };
    }
    if (parsedPercent === null) return null;
    return percentToSize(croppedDims.width, croppedDims.height, parsedPercent);
  }, [croppedDims, mode, parsedWidth, parsedHeight, parsedPercent]);

  const dimsError = useMemo(() => {
    if (!outputDims) return null;
    if (outputDims.width > 12000 || outputDims.height > 12000) {
      return "Output dimensions cannot exceed 12,000 px on either side.";
    }
    if (outputDims.width * outputDims.height > MAX_OUTPUT_PIXELS) {
      return "Those dimensions are too large to process on this device. Try smaller values.";
    }
    return null;
  }, [outputDims]);

  const resetResult = () => {
    setResult(null);
    setResultSignature(null);
  };

  const loadFile = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const validated = await validateImageFile(file);
      const info = await inspectImage(file, validated.kind);
      const typedBlob = file.type === validated.mime ? file : new Blob([file], { type: validated.mime });
      const nextBitmap = await createImageBitmap(typedBlob);

      setSource({
        file,
        kind: validated.kind,
        name: file.name,
        size: file.size,
        width: info.width,
        height: info.height,
      });
      setBitmap((previous) => {
        previous?.close();
        return nextBitmap;
      });
      setRotate(0);
      setFlipH(false);
      setFlipV(false);
      setCropEnabled(false);
      setCrop(DEFAULT_CROP);
      setMode("dimensions");
      setUnit("px");
      setDpi(300);
      setWidthInput(String(info.width));
      setHeightInput(String(info.height));
      setPercentInput("100");
      setLockAspect(true);
      setFormat(validated.kind);
      setQuality(validated.kind === "png" ? 100 : 90);
      setBackground("#ffffff");
      resetResult();
    } catch (err) {
      setError(getErrorMessage(err, "This image could not be opened. Please try another file."));
    } finally {
      setLoading(false);
    }
  };

  /** Keep height in step with width (and the current crop/orientation) when the ratio is locked. */
  const syncHeightToWidth = (
    widthValue: string,
    nextRotate = rotate,
    nextCrop: CropArea | null = cropEnabled ? crop : null,
    nextUnit: ResizeUnit = unit,
    nextDpi: number = safeDpi,
  ) => {
    if (!source || (!lockAspect && mode === "dimensions")) return;
    const raw = parseUnitValue(widthValue);
    if (raw === null) return;
    const widthPx = toPixels(raw, nextUnit, nextDpi);
    if (widthPx < 1) return;
    const bounds = rotatedBounds(source.width, source.height, nextRotate);
    const croppedWidth = nextCrop ? Math.max(1, Math.round(bounds.width * nextCrop.width)) : bounds.width;
    const croppedHeight = nextCrop ? Math.max(1, Math.round(bounds.height * nextCrop.height)) : bounds.height;
    const heightPx = Math.max(1, Math.min(12000, Math.round((widthPx * croppedHeight) / croppedWidth)));
    setHeightInput(fromPixels(heightPx, nextUnit, nextDpi));
  };

  const onWidthChange = (value: string) => {
    setWidthInput(value);
    if (lockAspect || mode === "width") syncHeightToWidth(value);
    resetResult();
  };

  const onHeightChange = (value: string) => {
    setHeightInput(value);
    if ((lockAspect || mode === "height") && croppedDims) {
      const raw = parseUnitValue(value);
      if (raw !== null) {
        const heightPx = toPixels(raw, unit, safeDpi);
        const widthPx = Math.max(1, Math.min(12000, Math.round((heightPx * croppedDims.width) / croppedDims.height)));
        setWidthInput(fromPixels(widthPx, unit, safeDpi));
      }
    }
    resetResult();
  };

  const onUnitChange = (nextUnit: ResizeUnit) => {
    if (nextUnit === unit) return;
    const wPx = parsedWidth ?? croppedDims?.width ?? null;
    const hPx = parsedHeight ?? croppedDims?.height ?? null;
    setUnit(nextUnit);
    if (wPx !== null) setWidthInput(fromPixels(wPx, nextUnit, safeDpi));
    if (hPx !== null) setHeightInput(fromPixels(hPx, nextUnit, safeDpi));
    resetResult();
  };

  const onDpiChange = (nextDpiRaw: string) => {
    const parsed = Number(nextDpiRaw);
    const nextDpi = Number.isFinite(parsed) && parsed >= 1 ? Math.min(2400, Math.round(parsed)) : 300;
    const wPx = parsedWidth ?? croppedDims?.width ?? null;
    const hPx = parsedHeight ?? croppedDims?.height ?? null;
    setDpi(nextDpi);
    if (unit !== "px") {
      if (wPx !== null) setWidthInput(fromPixels(wPx, unit, nextDpi));
      if (hPx !== null) setHeightInput(fromPixels(hPx, unit, nextDpi));
    }
    resetResult();
  };

  const onLockChange = (locked: boolean) => {
    setLockAspect(locked);
    if (locked) syncHeightToWidth(widthInput);
  };

  const turn = (delta: number) => {
    const nextRotate = normalizeAngle(rotate + delta);
    const nextCrop = cropEnabled ? DEFAULT_CROP : null;
    setRotate(nextRotate);
    if (cropEnabled) setCrop(DEFAULT_CROP);
    syncHeightToWidth(widthInput, nextRotate, nextCrop);
    resetResult();
  };

  const resetOrientation = () => {
    const nextCrop = cropEnabled ? DEFAULT_CROP : null;
    setRotate(0);
    setFlipH(false);
    setFlipV(false);
    if (cropEnabled) setCrop(DEFAULT_CROP);
    syncHeightToWidth(widthInput, 0, nextCrop);
    resetResult();
  };

  const onCropToggle = (enabled: boolean) => {
    const nextCrop = enabled ? DEFAULT_CROP : null;
    setCropEnabled(enabled);
    if (enabled) setCrop(DEFAULT_CROP);
    syncHeightToWidth(widthInput, rotate, nextCrop);
    resetResult();
  };

  const onCropChange = (next: CropArea) => {
    setCrop(next);
    syncHeightToWidth(widthInput, rotate, next);
    resetResult();
  };

  const applyPreset = (label: string) => {
    const preset = PRESETS.find((item) => item.label === label);
    if (!preset) return;
    setMode("dimensions");
    setUnit("px");
    setLockAspect(false);
    setWidthInput(String(preset.width));
    setHeightInput(String(preset.height));
    resetResult();
  };

  const buildOptions = () => {
    if (!source || !outputDims) return null;
    return {
      rotate,
      flipH,
      flipV,
      crop: cropEnabled ? crop : null,
      // Both modes end up as an exact pixel size; the worker handles the actual resize.
      resize: outputDims,
      background: format === "jpeg" ? background : null,
      output: { format, quality: quality / 100 },
    };
  };

  const currentSignature = useMemo(() => {
    if (!source) return "";
    return JSON.stringify({
      rotate,
      flipH,
      flipV,
      crop: cropEnabled ? crop : null,
      mode,
      outputDims,
      format,
      quality,
      background: format === "jpeg" ? background : null,
      size: source.size,
      name: source.name,
    });
  }, [source, rotate, flipH, flipV, cropEnabled, crop, mode, outputDims, format, quality, background]);

  const resultOutdated = Boolean(result) && resultSignature !== currentSignature;

  const handleProcess = async () => {
    if (!source || !outputDims) return;
    const options = buildOptions();
    if (!options) return;
    resetResult();
    setError(null);
    setProcessing(true);
    setProgress(0);
    const signatureAtStart = currentSignature;
    try {
      const processed = await processImage(source.file, source.kind, options, setProgress);
      setResult(processed);
      setResultSignature(signatureAtStart);
    } catch (err) {
      const message = getErrorMessage(err);
      if (!(err instanceof Error && err.name === "ToolError" && (err as { code?: string }).code === "cancelled")) {
        setError(message);
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleCancel = () => {
    cancelImageProcessing();
    setProcessing(false);
  };

  const startOver = () => {
    cancelImageProcessing();
    setSource(null);
    setBitmap((previous) => {
      previous?.close();
      return null;
    });
    resetResult();
    setError(null);
    setProcessing(false);
  };

  const handleDownload = () => {
    if (!result || !source) return;
    const ext = FORMAT_EXTENSION[result.format];
    downloadBlob(result.blob, replaceExtension(source.name, `.${ext}`).replace(/(\.[^.]+)$/, "-resized$1"));
  };

  const handleChooseAnother = () => fileInputRef.current?.click();

  const onPickAnother = (files: File[]) => {
    if (files[0]) void loadFile(files[0]);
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
            title={loading ? "Opening image…" : "Drop a photo here, or tap to choose one"}
            hint="JPG, PNG or WebP · up to 50 MB · one image at a time"
            disabled={loading}
          />
          <ul className="mt-4 grid gap-2 text-sm text-ink-soft sm:grid-cols-3">
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Resize by pixels or percentage
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Crop, rotate and flip with a live preview
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Download as JPG, PNG or WebP
            </li>
          </ul>
        </div>
      )}

      {source && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:items-start">
          {/* ── Controls ─────────────────────────────────────────────── */}
          <section
            aria-label="Resize settings"
            className="order-2 rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6 lg:order-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink" title={source.name}>
                  {source.name}
                </p>
                <p className="mt-0.5 text-xs text-ink-faint">
                  {formatDimension(source.width, source.height)} · {formatBytes(source.size)} ·{" "}
                  {IMAGE_LABEL[source.kind]} image
                </p>
              </div>
              <Button variant="secondary" size="sm" icon="swap" onClick={handleChooseAnother} disabled={processing}>
                Change image
              </Button>
            </div>

            <div className="mt-5 space-y-6">
              {/* Resize mode */}
              <div>
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[13px] font-semibold text-ink">Resize by</h2>
                    {mode !== "percent" && (
                      <div className="flex items-center gap-1.5">
                        <label htmlFor="pr-unit" className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                          Unit
                        </label>
                        <select
                          id="pr-unit"
                          value={unit}
                          onChange={(event) => onUnitChange(event.target.value as ResizeUnit)}
                          className="h-8 rounded-lg border border-line-strong bg-paper px-2 text-xs font-semibold text-ink outline-none focus:border-brand"
                        >
                          <option value="px">px</option>
                          <option value="mm">mm</option>
                          <option value="cm">cm</option>
                          <option value="in">in</option>
                        </select>
                        {unit !== "px" && (
                          <>
                            <label htmlFor="pr-dpi" className="ml-1 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                              DPI
                            </label>
                            <input
                              id="pr-dpi"
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={2400}
                              value={dpi}
                              onChange={(event) => onDpiChange(event.target.value)}
                              className="h-8 w-16 rounded-lg border border-line-strong bg-paper px-2 text-xs font-semibold tabular-nums text-ink outline-none focus:border-brand"
                            />
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <Segmented
                    ariaLabel="Resize method"
                    size="sm"
                    value={mode}
                    onChange={(value) => {
                      setMode(value);
                      if ((value === "dimensions" && lockAspect) || value === "width") syncHeightToWidth(widthInput);
                      resetResult();
                    }}
                    options={[
                      { value: "dimensions", label: "W × H" },
                      { value: "width", label: "Width only" },
                      { value: "height", label: "Height only" },
                      { value: "percent", label: "Percent" },
                    ]}
                  />
                </div>

                {mode === "dimensions" && (
                  <>
                    <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                      <Field label={`Width (${unit})`} htmlFor="pr-width">
                        <input
                          id="pr-width"
                          className="input-base tabular-nums"
                          type="number"
                          inputMode="decimal"
                          step={unit === "px" ? 1 : "any"}
                          min={0.01}
                          value={widthInput}
                          onChange={(event) => onWidthChange(event.target.value)}
                        />
                      </Field>
                      <span className="pb-2.5 text-ink-faint" aria-hidden="true">
                        ×
                      </span>
                      <Field label={`Height (${unit})`} htmlFor="pr-height">
                        <input
                          id="pr-height"
                          className="input-base tabular-nums"
                          type="number"
                          inputMode="decimal"
                          step={unit === "px" ? 1 : "any"}
                          min={0.01}
                          value={heightInput}
                          onChange={(event) => onHeightChange(event.target.value)}
                        />
                      </Field>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <Toggle id="pr-lock" checked={lockAspect} onChange={onLockChange} label="Keep aspect ratio" />
                      <select
                        aria-label="Size presets"
                        className="input-base h-9 w-auto max-w-[240px] py-1 text-xs"
                        value=""
                        onChange={(event) => applyPreset(event.target.value)}
                      >
                        <option value="">Common presets…</option>
                        {PRESETS.map((preset) => (
                          <option key={preset.label} value={preset.label}>
                            {preset.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                      Tip: pick <strong>Width only</strong> or <strong>Height only</strong> above to resize by one side
                      automatically. Presets are generic size helpers, not official requirements.
                    </p>
                  </>
                )}

                {mode === "width" && (
                  <div className="mt-3 space-y-2.5">
                    <Field
                      label={`Target width (${unit})`}
                      htmlFor="pr-width-only"
                      hint={
                        outputDims
                          ? `Height adjusts automatically to ${unit === "px" ? `${outputDims.height} px` : `${fromPixels(outputDims.height, unit, safeDpi)} ${unit} (${outputDims.height} px)`} to prevent distortion.`
                          : "Enter a width to calculate the height automatically."
                      }
                    >
                      <input
                        id="pr-width-only"
                        className="input-base max-w-[220px] tabular-nums"
                        type="number"
                        inputMode="decimal"
                        step={unit === "px" ? 1 : "any"}
                        min={0.01}
                        value={widthInput}
                        onChange={(event) => onWidthChange(event.target.value)}
                      />
                    </Field>
                    {unit === "px" && (
                      <div className="flex flex-wrap gap-1.5">
                        {[300, 600, 800, 1080, 1280, 1920].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => onWidthChange(String(val))}
                            className="rounded-md border border-line bg-paper px-2.5 py-1 text-[11px] font-semibold tabular-nums text-ink-soft hover:border-brand/40 hover:text-brand"
                          >
                            {val} px
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {mode === "height" && (
                  <div className="mt-3 space-y-2.5">
                    <Field
                      label={`Target height (${unit})`}
                      htmlFor="pr-height-only"
                      hint={
                        outputDims
                          ? `Width adjusts automatically to ${unit === "px" ? `${outputDims.width} px` : `${fromPixels(outputDims.width, unit, safeDpi)} ${unit} (${outputDims.width} px)`} to prevent distortion.`
                          : "Enter a height to calculate the width automatically."
                      }
                    >
                      <input
                        id="pr-height-only"
                        className="input-base max-w-[220px] tabular-nums"
                        type="number"
                        inputMode="decimal"
                        step={unit === "px" ? 1 : "any"}
                        min={0.01}
                        value={heightInput}
                        onChange={(event) => onHeightChange(event.target.value)}
                      />
                    </Field>
                    {unit === "px" && (
                      <div className="flex flex-wrap gap-1.5">
                        {[300, 500, 600, 720, 1080, 1920].map((val) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => onHeightChange(String(val))}
                            className="rounded-md border border-line bg-paper px-2.5 py-1 text-[11px] font-semibold tabular-nums text-ink-soft hover:border-brand/40 hover:text-brand"
                          >
                            {val} px
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {mode === "percent" && (
                  <div className="mt-3 space-y-2.5">
                    <Field
                      label="Scale"
                      htmlFor="pr-percent"
                      hint={
                        croppedDims
                          ? `Result: ${formatDimension(Math.round((croppedDims.width * (parsedPercent ?? 0)) / 100), Math.round((croppedDims.height * (parsedPercent ?? 0)) / 100))}`
                          : undefined
                      }
                      labelExtra={
                        <div className="flex gap-1">
                          {[25, 50, 75, 100].map((value) => (
                            <button
                              key={value}
                              type="button"
                              onClick={() => {
                                setPercentInput(String(value));
                                resetResult();
                              }}
                              className="rounded-md border border-line bg-paper px-2 py-0.5 text-[11px] font-semibold text-ink-soft transition-colors hover:border-brand/40 hover:text-brand"
                            >
                              {value}%
                            </button>
                          ))}
                        </div>
                      }
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={5}
                          max={200}
                          step={5}
                          aria-label="Scale percentage slider"
                          value={Math.min(200, Math.max(5, parsedPercent ?? 100))}
                          onChange={(event) => {
                            setPercentInput(event.target.value);
                            resetResult();
                          }}
                          className="range flex-1"
                        />
                        <div className="relative w-24 shrink-0">
                          <input
                            id="pr-percent"
                            className="input-base pr-7 tabular-nums"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={1000}
                            value={percentInput}
                            onChange={(event) => {
                              setPercentInput(event.target.value);
                              resetResult();
                            }}
                          />
                          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-ink-faint">
                            %
                          </span>
                        </div>
                      </div>
                    </Field>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-paper px-3 py-2 text-xs text-ink-soft">
                  <span className="font-semibold text-ink">Output:</span>
                  {outputDims ? (
                    <>
                      <span className="tabular-nums">{formatDimension(outputDims.width, outputDims.height)}</span>
                      <span className="text-ink-faint">·</span>
                      <span>{FORMAT_LABEL[format]}</span>
                    </>
                  ) : (
                    <span>Enter valid dimensions to continue.</span>
                  )}
                </div>
                {dimsError && (
                  <p className="mt-2 text-xs font-medium text-danger" role="alert">
                    {dimsError}
                  </p>
                )}
              </div>

              {/* Crop & orientation */}
              <div className="border-t border-line pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-[13px] font-semibold text-ink">Crop &amp; orientation</h2>
                  <Toggle id="pr-crop" checked={cropEnabled} onChange={onCropToggle} label="Crop image" />
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" icon="rotateLeft" onClick={() => turn(-90)}>
                    Rotate left
                  </Button>
                  <Button variant="secondary" size="sm" icon="rotateRight" onClick={() => turn(90)}>
                    Rotate right
                  </Button>
                  <Button
                    variant={flipH ? "outline" : "secondary"}
                    size="sm"
                    icon="flipH"
                    aria-pressed={flipH}
                    onClick={() => {
                      setFlipH((value) => !value);
                      resetResult();
                    }}
                  >
                    Flip horizontal
                  </Button>
                  <Button
                    variant={flipV ? "outline" : "secondary"}
                    size="sm"
                    icon="flipV"
                    aria-pressed={flipV}
                    onClick={() => {
                      setFlipV((value) => !value);
                      resetResult();
                    }}
                  >
                    Flip vertical
                  </Button>
                  <Button variant="ghost" size="sm" icon="undo" onClick={resetOrientation}>
                    Reset
                  </Button>
                </div>
                {cropEnabled && (
                  <p className="mt-2 text-xs text-ink-faint">
                    Drag the white box or its corners on the preview to choose the crop area. Current crop:{" "}
                    {formatDimension(
                      Math.round(oriented!.width * crop.width),
                      Math.round(oriented!.height * crop.height),
                    )}{" "}
                    px.
                  </p>
                )}
              </div>

              {/* Output */}
              <div className="border-t border-line pt-5">
                <h2 className="text-[13px] font-semibold text-ink">Output format</h2>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Segmented
                    ariaLabel="Output format"
                    value={format}
                    onChange={(value) => {
                      setFormat(value);
                      resetResult();
                    }}
                    options={[
                      { value: "jpeg", label: "JPG" },
                      { value: "png", label: "PNG" },
                      { value: "webp", label: "WebP" },
                    ]}
                  />
                  {format !== "png" ? (
                    <div className="flex min-w-[190px] flex-1 items-center gap-2.5">
                      <label htmlFor="pr-quality" className="whitespace-nowrap text-xs font-medium text-ink-soft">
                        Quality <span className="font-semibold text-ink tabular-nums">{quality}%</span>
                      </label>
                      <input
                        id="pr-quality"
                        className="range"
                        type="range"
                        min={10}
                        max={100}
                        step={1}
                        value={quality}
                        onChange={(event) => {
                          setQuality(Number(event.target.value));
                          resetResult();
                        }}
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-ink-faint">PNG is lossless — no quality setting needed.</p>
                  )}
                </div>
                {format === "jpeg" && (
                  <div className="mt-3 flex items-center gap-2.5 text-xs text-ink-soft">
                    <label htmlFor="pr-bg" className="font-medium">
                      Background where transparent
                    </label>
                    <input
                      id="pr-bg"
                      type="color"
                      value={background}
                      onChange={(event) => {
                        setBackground(event.target.value);
                        resetResult();
                      }}
                      className="h-7 w-9 cursor-pointer rounded border border-line-strong bg-card p-0.5"
                      aria-label="JPG background colour"
                    />
                    <span className="font-mono text-[11px] text-ink-faint">{background}</span>
                    <span className="text-ink-faint">JPG has no transparency.</span>
                  </div>
                )}
              </div>

              {/* Action */}
              <div className="border-t border-line pt-5">
                {processing ? (
                  <div className="space-y-2.5">
                    <ProgressBar value={progress} label="Resizing image…" />
                    <Button variant="secondary" size="sm" onClick={handleCancel} icon="x">
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      size="lg"
                      icon="resize"
                      onClick={handleProcess}
                      disabled={!outputDims || Boolean(dimsError) || loading}
                    >
                      Resize image
                    </Button>
                    <Button variant="ghost" size="md" icon="x" onClick={startOver}>
                      Start over
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ── Preview & result ─────────────────────────────────────── */}
          <div className="order-1 space-y-4 lg:order-2">
            <section aria-label="Preview" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[13px] font-semibold text-ink">Live preview</h2>
                <span className="text-xs text-ink-faint">
                  {oriented ? formatDimension(oriented.width, oriented.height) : ""}
                  {rotate ? ` · rotated ${rotate}°` : ""}
                </span>
              </div>

              {bitmap &&
                (cropEnabled ? (
                  <CropBox rect={crop} onChange={onCropChange}>
                    <OrientedPreviewCanvas
                      bitmap={bitmap}
                      rotate={rotate}
                      flipH={flipH}
                      flipV={flipV}
                      className="block h-auto max-h-[420px] w-auto max-w-full"
                    />
                  </CropBox>
                ) : (
                  <div className="flex justify-center rounded-xl border border-line bg-paper-deep/50 p-3">
                    <OrientedPreviewCanvas
                      bitmap={bitmap}
                      rotate={rotate}
                      flipH={flipH}
                      flipV={flipV}
                      className="block h-auto max-h-[420px] w-auto max-w-full rounded-lg"
                    />
                  </div>
                ))}
              <p className="mt-3 text-xs leading-relaxed text-ink-faint">
                Preview is scaled down for speed. The download is processed at your chosen full output dimensions.
              </p>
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
                    Your resized image is ready
                  </h2>
                  <Badge tone="ok">{FORMAT_LABEL[result.format]}</Badge>
                </div>

                <div className="mt-4 flex justify-center rounded-xl border border-line bg-paper-deep/50 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resultUrl}
                    alt="Resized image preview"
                    className="checkerboard h-auto max-h-[300px] w-auto max-w-full rounded-lg object-contain"
                  />
                </div>

                <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-paper px-2 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Dimensions</dt>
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

                {result.size > source.size && (
                  <p className="mt-3 text-xs leading-relaxed text-accent-deep">
                    The result is larger than the original file. That can happen with high-quality settings or when
                    changing format — lower the quality or try WebP to make it smaller.
                  </p>
                )}

                {resultOutdated && (
                  <Alert tone="warning" className="mt-3">
                    You changed a setting after this result was made. Download it now, or resize again to apply the
                    new settings.
                  </Alert>
                )}

                <div className="mt-4 flex flex-wrap gap-3">
                  <Button size="lg" icon="download" onClick={handleDownload} disabled={processing}>
                    Download {replaceExtension(source.name, `.${FORMAT_EXTENSION[result.format]}`).replace(/(\.[^.]+)$/, "-resized$1")}
                  </Button>
                </div>
              </section>
            )}

            {!result && !processing && (
              <div className="rounded-2xl border border-dashed border-line-strong bg-card/50 p-4 text-xs leading-relaxed text-ink-faint">
                Adjust the settings on the left, then choose <strong className="font-semibold text-ink-soft">Resize image</strong>.
                Your resized file will appear here with its final dimensions and size before you download it.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
