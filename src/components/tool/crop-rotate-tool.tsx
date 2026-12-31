"use client";

import { useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, Field, ProgressBar, Segmented, Spinner, Toggle } from "@/components/ui";
import { Icon } from "@/components/icons";
import { CropBox } from "@/components/tool/crop-box";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { OrientedPreviewCanvas } from "@/components/tool/oriented-preview";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { IMAGE_LABEL, inspectImage, validateImageFile, type ImageKind } from "@/lib/files";
import { FORMAT_EXTENSION, FORMAT_LABEL, type CropArea, type OutputFormat } from "@/lib/image/types";
import { MAX_OUTPUT_PIXELS, normalizeAngle, rotatedBounds } from "@/lib/image/math";
import { cancelImageProcessing, processImage, type ProcessedImage } from "@/lib/image/client";
import { formatBytes, formatDimension, parsePositiveNumber, replaceExtension, stripExtension } from "@/lib/format";
import { useObjectUrl } from "@/lib/hooks/use-object-url";

const ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
const DEFAULT_CROP: CropArea = { x: 0.05, y: 0.05, width: 0.9, height: 0.9 };
const FULL_CROP: CropArea = { x: 0, y: 0, width: 1, height: 1 };

interface SourceState {
  file: File;
  kind: ImageKind;
  name: string;
  size: number;
  width: number;
  height: number;
}

export function CropRotateTool() {
  const [source, setSource] = useState<SourceState | null>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [quarterTurns, setQuarterTurns] = useState(0);
  const [fineAngle, setFineAngle] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [crop, setCrop] = useState<CropArea>(DEFAULT_CROP);
  const [wholeImage, setWholeImage] = useState(false);

  const [format, setFormat] = useState<OutputFormat>("jpeg");
  const [quality, setQuality] = useState(92);
  const [background, setBackground] = useState("#ffffff");

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ProcessedImage | null>(null);
  const [resultSignature, setResultSignature] = useState<string | null>(null);
  const resultUrl = useObjectUrl(result?.blob ?? null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const totalRotation = normalizeAngle(quarterTurns + fineAngle);
  const oriented = useMemo(
    () => (source ? rotatedBounds(source.width, source.height, totalRotation) : null),
    [source, totalRotation],
  );

  const cropPixels = useMemo(() => {
    if (!oriented) return null;
    return {
      width: Math.max(1, Math.round(oriented.width * crop.width)),
      height: Math.max(1, Math.round(oriented.height * crop.height)),
    };
  }, [oriented, crop]);

  const cropTooBig = Boolean(cropPixels && cropPixels.width * cropPixels.height > MAX_OUTPUT_PIXELS);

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
      setQuarterTurns(0);
      setFineAngle(0);
      setFlipH(false);
      setFlipV(false);
      setCrop(DEFAULT_CROP);
      setWholeImage(false);
      setFormat(validated.kind === "png" ? "png" : validated.kind);
      setQuality(92);
      setBackground("#ffffff");
      resetResult();
    } catch (err) {
      setError(getErrorMessage(err, "This image could not be opened. Please try another file."));
    } finally {
      setLoading(false);
    }
  };

  const onRotate = (delta: number) => {
    setQuarterTurns((value) => normalizeAngle(value + delta));
    setFineAngle(0);
    setCrop(DEFAULT_CROP);
    setWholeImage(false);
    resetResult();
  };

  const onStraighten = (value: number) => {
    setFineAngle(value);
    setCrop(DEFAULT_CROP);
    setWholeImage(false);
    resetResult();
  };

  const onCropChange = (next: CropArea) => {
    const isFull = next.x <= 0.0005 && next.y <= 0.0005 && next.width >= 0.999 && next.height >= 0.999;
    setWholeImage(isFull);
    setCrop(next);
    resetResult();
  };

  const currentSignature = useMemo(() => {
    if (!source) return "";
    return JSON.stringify({
      totalRotation,
      flipH,
      flipV,
      crop,
      format,
      quality,
      background: format === "jpeg" ? background : null,
      size: source.size,
      name: source.name,
    });
  }, [source, totalRotation, flipH, flipV, crop, format, quality, background]);

  const resultOutdated = Boolean(result) && resultSignature !== currentSignature;

  const handleProcess = async () => {
    if (!source) return;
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
          rotate: totalRotation,
          flipH,
          flipV,
          crop,
          background: format === "jpeg" ? background : null,
          output: { format, quality: quality / 100 },
        },
        setProgress,
      );
      setResult(processed);
      setResultSignature(signatureAtStart);
    } catch (err) {
      if (!(err instanceof Error && (err as { code?: string }).code === "cancelled")) {
        setError(getErrorMessage(err));
      }
    } finally {
      setProcessing(false);
    }
  };

  const handleDownload = () => {
    if (!result || !source) return;
    const filename = replaceExtension(source.name, `.${FORMAT_EXTENSION[result.format]}`).replace(
      /(\.[^.]+)$/,
      "-edited$1",
    );
    downloadBlob(result.blob, filename);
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
            title={loading ? "Opening image…" : "Drop an image here, or tap to choose one"}
            hint="JPG, PNG or WebP · up to 50 MB"
            icon="crop"
            disabled={loading}
          />
          <ul className="mt-4 grid gap-2 text-sm text-ink-soft sm:grid-cols-3">
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Drag the crop box or its corners
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Rotate in 90° steps or straighten by degrees
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Flip, convert and download
            </li>
          </ul>
        </div>
      )}

      {source && oriented && cropPixels && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:items-start">
          {/* Controls */}
          <section
            aria-label="Crop and rotate settings"
            className="order-2 rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6 lg:order-1"
          >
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
              {/* Rotate */}
              <div>
                <h2 className="text-[13px] font-semibold text-ink">Rotate &amp; flip</h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" icon="rotateLeft" onClick={() => onRotate(-90)}>
                    90° left
                  </Button>
                  <Button variant="secondary" size="sm" icon="rotateRight" onClick={() => onRotate(90)}>
                    90° right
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
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-[13px]">
                    <label htmlFor="cr-straighten" className="font-semibold text-ink">
                      Straighten
                    </label>
                    <span className="font-mono text-xs text-ink-soft tabular-nums">
                      {fineAngle > 0 ? `+${fineAngle}` : fineAngle}°
                    </span>
                  </div>
                  <input
                    id="cr-straighten"
                    className="range mt-1"
                    type="range"
                    min={-45}
                    max={45}
                    step={1}
                    value={fineAngle}
                    onChange={(event) => onStraighten(Number(event.target.value))}
                  />
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-ink-faint">Fine rotation fills the corners; crop inside them.</p>
                    {fineAngle !== 0 && (
                      <button
                        type="button"
                        className="text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2"
                        onClick={() => onStraighten(0)}
                      >
                        Reset angle
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Crop */}
              <div className="border-t border-line pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[13px] font-semibold text-ink">Crop area</h2>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant={wholeImage ? "outline" : "secondary"}
                      size="sm"
                      onClick={() => {
                        setCrop(DEFAULT_CROP);
                        setWholeImage(false);
                        resetResult();
                      }}
                    >
                      Trim 5% border
                    </Button>
                    <Button
                      variant={wholeImage ? "outline" : "secondary"}
                      size="sm"
                      onClick={() => {
                        setCrop(FULL_CROP);
                        setWholeImage(true);
                        resetResult();
                      }}
                    >
                      Keep whole image
                    </Button>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Ratio:</span>
                  {[
                    { label: "1:1", ratio: 1 },
                    { label: "4:3", ratio: 4 / 3 },
                    { label: "3:4", ratio: 3 / 4 },
                    { label: "3:2", ratio: 3 / 2 },
                    { label: "16:9", ratio: 16 / 9 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        if (!oriented) return;
                        const canvasRatio = oriented.width / oriented.height;
                        let w = 0.92;
                        let h = (w * canvasRatio) / preset.ratio;
                        if (h > 0.92) {
                          h = 0.92;
                          w = (h * preset.ratio) / canvasRatio;
                        }
                        setCrop({ x: (1 - w) / 2, y: (1 - h) / 2, width: w, height: h });
                        setWholeImage(false);
                        resetResult();
                      }}
                      className="rounded-md border border-line-strong bg-paper px-2.5 py-1 text-xs font-semibold tabular-nums text-ink-soft transition-colors hover:border-brand hover:text-brand"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-lg bg-paper px-3 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Cropped size</dt>
                    <dd className="mt-0.5 font-bold tabular-nums text-ink">
                      {cropPixels.width} × {cropPixels.height} px
                    </dd>
                  </div>
                  <div className="rounded-lg bg-paper px-3 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Canvas after rotation</dt>
                    <dd className="mt-0.5 font-bold tabular-nums text-ink">
                      {oriented.width} × {oriented.height} px
                    </dd>
                  </div>
                </dl>
                {cropTooBig && (
                  <p className="mt-2 text-xs font-medium text-danger" role="alert">
                    This crop area is too large to process at full resolution. Crop it a little smaller.
                  </p>
                )}
                <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                  Drag the white box to move it, drag its four corners to resize, or click outside the box to draw a
                  new crop area.
                </p>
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
                      <label htmlFor="cr-quality" className="whitespace-nowrap text-xs font-medium text-ink-soft">
                        Quality <span className="font-semibold text-ink tabular-nums">{quality}%</span>
                      </label>
                      <input
                        id="cr-quality"
                        className="range"
                        type="range"
                        min={10}
                        max={100}
                        value={quality}
                        onChange={(event) => {
                          setQuality(Number(event.target.value));
                          resetResult();
                        }}
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-ink-faint">PNG is lossless and keeps transparency in the corners.</p>
                  )}
                </div>
                {format === "jpeg" && (
                  <div className="mt-3 flex items-center gap-2.5 text-xs text-ink-soft">
                    <label htmlFor="cr-bg" className="font-medium">
                      Corner background
                    </label>
                    <input
                      id="cr-bg"
                      type="color"
                      value={background}
                      onChange={(event) => {
                        setBackground(event.target.value);
                        resetResult();
                      }}
                      className="h-7 w-9 cursor-pointer rounded border border-line-strong bg-card p-0.5"
                      aria-label="Background colour for corners"
                    />
                    <span className="font-mono text-[11px] text-ink-faint">{background}</span>
                    <span className="text-ink-faint">JPG has no transparency.</span>
                  </div>
                )}
                <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                  If you rotate by a non-90° angle and keep the whole image, the corners are transparent in PNG/WebP
                  and filled with the colour above in JPG.
                </p>
              </div>

              {/* Action */}
              <div className="border-t border-line pt-5">
                {processing ? (
                  <div className="space-y-2.5">
                    <ProgressBar value={progress} label="Applying crop & rotation…" />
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
                    <Button size="lg" icon="crop" onClick={handleProcess} disabled={cropTooBig}>
                      Apply &amp; prepare download
                    </Button>
                    <Button variant="ghost" icon="x" onClick={startOver}>
                      Start over
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Preview + result */}
          <div className="order-1 space-y-4 lg:order-2">
            <section aria-label="Interactive preview" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[13px] font-semibold text-ink">Interactive preview</h2>
                <span className="text-xs text-ink-faint tabular-nums">
                  {oriented.width} × {oriented.height} px · {Math.round(totalRotation)}°
                </span>
              </div>
              {bitmap && (
                <CropBox rect={crop} onChange={onCropChange}>
                  <OrientedPreviewCanvas
                    bitmap={bitmap}
                    rotate={totalRotation}
                    flipH={flipH}
                    flipV={flipV}
                    className="checkerboard block h-auto max-h-[440px] w-auto max-w-full"
                  />
                </CropBox>
              )}
              <p className="mt-3 text-xs leading-relaxed text-ink-faint">
                The checkerboard shows transparent areas. The preview is scaled for speed; the export uses your full
                image resolution.
              </p>
            </section>

            {result && resultUrl && (
              <section aria-label="Result" className="animate-fade-up rounded-3xl border border-ok/30 bg-card p-4 shadow-card sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-ok-soft text-ok">
                      <Icon name="check" className="h-3.5 w-3.5" />
                    </span>
                    Your edited image is ready
                  </h2>
                  <Badge tone="ok">{FORMAT_LABEL[result.format]}</Badge>
                </div>
                <div className="mt-4 flex justify-center rounded-xl border border-line bg-paper-deep/50 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resultUrl}
                    alt="Cropped and rotated image preview"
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
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Rotation</dt>
                    <dd className="mt-0.5 text-sm font-bold tabular-nums text-ink">{Math.round(totalRotation)}°</dd>
                  </div>
                </dl>
                {resultOutdated && (
                  <Alert tone="warning" className="mt-3">
                    You changed a setting after this result was made. Download it now, or prepare the image again to
                    apply the changes.
                  </Alert>
                )}
                <div className="mt-4">
                  <Button size="lg" icon="download" onClick={handleDownload} disabled={processing}>
                    Download edited image
                  </Button>
                </div>
              </section>
            )}

            {!result && !processing && (
              <div className="rounded-2xl border border-dashed border-line-strong bg-card/50 p-4 text-xs leading-relaxed text-ink-faint">
                Adjust the crop and rotation, then choose{" "}
                <strong className="font-semibold text-ink-soft">Apply &amp; prepare download</strong>. You will see the
                final dimensions and size before saving.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
