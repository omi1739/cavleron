"use client";

import { useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, ProgressBar, Segmented } from "@/components/ui";
import { Icon } from "@/components/icons";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { IMAGE_LABEL, inspectImage, validateImageFile, type ImageKind } from "@/lib/files";
import { FORMAT_EXTENSION, FORMAT_LABEL, type OutputFormat } from "@/lib/image/types";
import { cancelImageProcessing, processImage, type ProcessedImage } from "@/lib/image/client";
import { formatBytes, formatDimension, replaceExtension } from "@/lib/format";
import { useObjectUrl } from "@/lib/hooks/use-object-url";

const ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";

interface SourceState {
  file: File;
  kind: ImageKind;
  name: string;
  size: number;
  width: number;
  height: number;
}

function defaultTargetFor(kind: ImageKind): OutputFormat {
  return kind === "png" ? "jpeg" : "png";
}

export function ImageConverterTool() {
  const [source, setSource] = useState<SourceState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [target, setTarget] = useState<OutputFormat>("png");
  const [quality, setQuality] = useState(92);
  const [background, setBackground] = useState("#ffffff");

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ProcessedImage | null>(null);
  const [resultSignature, setResultSignature] = useState<string | null>(null);

  const originalUrl = useObjectUrl(source?.file ?? null);
  const resultUrl = useObjectUrl(result?.blob ?? null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadFile = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const validated = await validateImageFile(file);
      const info = await inspectImage(file, validated.kind);
      setSource({
        file,
        kind: validated.kind,
        name: file.name,
        size: file.size,
        width: info.width,
        height: info.height,
      });
      setTarget(defaultTargetFor(validated.kind));
      setQuality(92);
      setBackground("#ffffff");
      setResult(null);
      setResultSignature(null);
    } catch (err) {
      setError(getErrorMessage(err, "This image could not be opened. Please try another file."));
    } finally {
      setLoading(false);
    }
  };

  const currentSignature = useMemo(() => {
    if (!source) return "";
    return JSON.stringify({
      name: source.name,
      size: source.size,
      target,
      quality,
      background: target === "jpeg" ? background : null,
    });
  }, [source, target, quality, background]);

  const resultOutdated = Boolean(result) && resultSignature !== currentSignature;
  const sameAsSource = source && target === source.kind;

  const handleConvert = async () => {
    if (!source) return;
    setResult(null);
    setResultSignature(null);
    setError(null);
    setProcessing(true);
    setProgress(0);
    const signatureAtStart = currentSignature;
    try {
      const processed = await processImage(
        source.file,
        source.kind,
        {
          background: target === "jpeg" ? background : null,
          output: { format: target, quality: quality / 100 },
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
    downloadBlob(result.blob, replaceExtension(source.name, `.${FORMAT_EXTENSION[result.format]}`));
  };

  const startOver = () => {
    cancelImageProcessing();
    setSource(null);
    setResult(null);
    setResultSignature(null);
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
            icon="convert"
            disabled={loading}
          />
          <div className="mt-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Supported conversions</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {["JPG → PNG", "PNG → JPG", "JPG → WebP", "PNG → WebP", "WebP → JPG", "WebP → PNG"].map((item) => (
                <span
                  key={item}
                  className="rounded-full border border-line bg-paper px-3 py-1 text-xs font-semibold text-ink-soft"
                >
                  {item}
                </span>
              ))}
            </div>
            <p className="mt-4 text-sm leading-relaxed text-ink-soft">
              Transparency is kept when converting to PNG or WebP. JPG cannot store transparency, so transparent areas
              are filled with a background colour you choose.
            </p>
          </div>
        </div>
      )}

      {source && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:items-start">
          <section aria-label="Conversion settings" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink" title={source.name}>
                  {source.name}
                </p>
                <p className="mt-0.5 text-xs text-ink-faint">
                  {IMAGE_LABEL[source.kind]} · {formatDimension(source.width, source.height)} ·{" "}
                  {formatBytes(source.size)}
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
              <div>
                <h2 className="text-[13px] font-semibold text-ink">Convert to</h2>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Segmented
                    ariaLabel="Target format"
                    value={target}
                    onChange={(value) => {
                      setTarget(value);
                      setResult(null);
                    }}
                    options={[
                      { value: "jpeg", label: "JPG" },
                      { value: "png", label: "PNG" },
                      { value: "webp", label: "WebP" },
                    ]}
                  />
                  {target === "png" ? (
                    <span className="text-xs text-ink-faint">PNG is lossless and supports transparency.</span>
                  ) : (
                    <div className="flex min-w-[190px] flex-1 items-center gap-2.5">
                      <label htmlFor="ic-quality" className="whitespace-nowrap text-xs font-medium text-ink-soft">
                        Quality <span className="font-semibold text-ink tabular-nums">{quality}%</span>
                      </label>
                      <input
                        id="ic-quality"
                        className="range"
                        type="range"
                        min={10}
                        max={100}
                        value={quality}
                        onChange={(event) => {
                          setQuality(Number(event.target.value));
                          setResult(null);
                        }}
                      />
                    </div>
                  )}
                </div>
                {sameAsSource && (
                  <p className="mt-2 text-xs text-ink-faint">
                    That is already the image&rsquo;s current format. Pick a different target to convert it, or continue
                    to re-save it with new settings.
                  </p>
                )}
              </div>

              {target === "jpeg" && (
                <div className="rounded-xl border border-accent/40 bg-accent-soft/70 p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-card text-accent-deep">
                      <Icon name="info" className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-bold text-accent-deep">JPG does not support transparency</p>
                      <p className="mt-1 text-xs leading-relaxed text-accent-deep/85">
                        If this image has transparent pixels, they will be filled with the colour below in the result.
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2.5 text-xs text-ink-soft">
                        <label htmlFor="ic-bg" className="font-semibold text-ink">
                          Fill colour
                        </label>
                        <input
                          id="ic-bg"
                          type="color"
                          value={background}
                          onChange={(event) => {
                            setBackground(event.target.value);
                            setResult(null);
                          }}
                          className="h-8 w-10 cursor-pointer rounded border border-line-strong bg-card p-0.5"
                        />
                        <span className="font-mono text-[11px] text-ink-faint">{background}</span>
                        {["#ffffff", "#000000", "#f6f3eb"].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setBackground(preset);
                              setResult(null);
                            }}
                            className="rounded-md border border-line bg-card px-2 py-1 text-[11px] font-semibold text-ink-soft transition-colors hover:border-brand/40 hover:text-brand"
                            style={{ boxShadow: `inset 0 -3px 0 ${preset}` }}
                          >
                            {preset === "#ffffff" ? "White" : preset === "#000000" ? "Black" : "Paper"}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="border-t border-line pt-5">
                {processing ? (
                  <div className="space-y-2.5">
                    <ProgressBar value={progress} label="Converting image…" />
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
                    <Button size="lg" icon="convert" onClick={handleConvert} disabled={loading}>
                      Convert to {FORMAT_LABEL[target]}
                    </Button>
                    <Button variant="ghost" icon="x" onClick={startOver}>
                      Start over
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </section>

          <div className="space-y-4">
            <section aria-label="Original image" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-[13px] font-semibold text-ink">Original</h2>
                <Badge>{IMAGE_LABEL[source.kind]}</Badge>
              </div>
              <div className="flex justify-center rounded-xl border border-line bg-paper-deep/50 p-3">
                {originalUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={originalUrl}
                    alt={`Original ${source.name}`}
                    className="checkerboard h-auto max-h-[260px] w-auto max-w-full rounded-lg object-contain"
                  />
                )}
              </div>
            </section>

            {result && resultUrl && (
              <section aria-label="Converted image" className="animate-fade-up rounded-3xl border border-ok/30 bg-card p-4 shadow-card sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-ok-soft text-ok">
                      <Icon name="check" className="h-3.5 w-3.5" />
                    </span>
                    Converted image is ready
                  </h2>
                  <Badge tone="ok">{FORMAT_LABEL[result.format]}</Badge>
                </div>
                <div className="mt-4 flex justify-center rounded-xl border border-line bg-paper-deep/50 p-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resultUrl}
                    alt="Converted image preview"
                    className="checkerboard h-auto max-h-[260px] w-auto max-w-full rounded-lg object-contain"
                  />
                </div>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-paper px-2 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Format</dt>
                    <dd className="mt-0.5 text-sm font-bold text-ink">
                      {IMAGE_LABEL[source.kind]} → {FORMAT_LABEL[result.format]}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-paper px-2 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Dimensions</dt>
                    <dd className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                      {result.width} × {result.height}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-paper px-2 py-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">File size</dt>
                    <dd className="mt-0.5 text-sm font-bold tabular-nums text-ink">
                      {formatBytes(result.size)}{" "}
                      <span className="font-medium text-ink-faint">(was {formatBytes(source.size)})</span>
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-xs leading-relaxed text-ink-faint">
                  The checkerboard behind the preview shows transparent areas. {FORMAT_LABEL[result.format]} files{" "}
                  {result.format === "jpeg"
                    ? "cannot store transparency, so any transparent areas were filled with your chosen colour."
                    : "keep transparent areas transparent."}
                </p>
                {resultOutdated && (
                  <Alert tone="warning" className="mt-3">
                    You changed a setting after this result was made. Download it now, or convert again to apply the
                    changes.
                  </Alert>
                )}
                <div className="mt-4">
                  <Button size="lg" icon="download" onClick={handleDownload} disabled={processing}>
                    Download {replaceExtension(source.name, `.${FORMAT_EXTENSION[result.format]}`)}
                  </Button>
                </div>
              </section>
            )}

            {!result && !processing && (
              <div className="rounded-2xl border border-dashed border-line-strong bg-card/50 p-4 text-xs leading-relaxed text-ink-faint">
                Choose a target format and press{" "}
                <strong className="font-semibold text-ink-soft">Convert to {FORMAT_LABEL[target]}</strong>. The result
                will appear here with its size and a transparency-aware preview before you download it.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
