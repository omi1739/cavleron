"use client";

import { useMemo, useRef, useState } from "react";
import { Alert, Badge, Button, IconButton, ProgressBar, Segmented, Spinner } from "@/components/ui";
import { Icon } from "@/components/icons";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { downloadBlob, downloadBlobsSequentially } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import {
  IMAGE_LABEL,
  LIMITS,
  inspectImage,
  validateImageFile,
  type ImageKind,
} from "@/lib/files";
import { FORMAT_EXTENSION, FORMAT_LABEL, type OutputFormat } from "@/lib/image/types";
import { cancelImageProcessing, processImage, type ProcessedImage } from "@/lib/image/client";
import {
  formatBytes,
  formatPercentChange,
  parseSizeToBytes,
  percentChange,
  replaceExtension,
  stripExtension,
} from "@/lib/format";
import { useObjectUrl } from "@/lib/hooks/use-object-url";

const ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";

type OutputChoice = "same" | OutputFormat;
type CompressMode = "quality" | "target";

interface CompressItem {
  id: string;
  file: File;
  kind: ImageKind;
  name: string;
  size: number;
  width: number;
  height: number;
  status: "queued" | "processing" | "done" | "error";
  progress: number;
  result?: ProcessedImage;
  error?: string;
  runMode?: CompressMode;
}

let idCounter = 0;
const nextId = () => `img-${(idCounter += 1)}-${Date.now().toString(36)}`;

function CompressItemCard({
  item,
  outdated,
  busy,
  onRemove,
  onRetry,
}: {
  item: CompressItem;
  outdated: boolean;
  busy: boolean;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const originalUrl = useObjectUrl(item.file);
  const resultUrl = useObjectUrl(item.result?.blob ?? null);
  const [showWarnings, setShowWarnings] = useState(false);

  const result = item.result;
  const change = result ? percentChange(item.size, result.size) : 0;
  const smaller = result ? result.size < item.size : false;

  return (
    <article className="rounded-2xl border border-line bg-card p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-ink" title={item.name}>
            {item.name}
          </p>
          <p className="mt-0.5 text-xs text-ink-faint">
            {IMAGE_LABEL[item.kind]} · {item.width} × {item.height} px · {formatBytes(item.size)}
          </p>
        </div>
        <div className="flex items-center gap-1">
          {item.status === "queued" && <Badge>Ready</Badge>}
          {item.status === "processing" && (
            <Badge tone="brand">
              <Spinner className="h-3 w-3" />
              Working
            </Badge>
          )}
          {item.status === "error" && <Badge tone="danger">Failed</Badge>}
          {item.status === "done" && result && (
            <>
              {item.runMode === "target" && (
                <Badge tone={result.targetMet ? "ok" : "danger"}>{result.targetMet ? "Target met" : "Target not met"}</Badge>
              )}
              <Badge tone={smaller ? "ok" : "accent"}>{formatPercentChange(change)}</Badge>
            </>
          )}
          <IconButton
            icon="trash"
            label={`Remove ${item.name}`}
            variant="ghost"
            size="sm"
            onClick={onRemove}
            disabled={busy && item.status === "processing"}
          />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Original</p>
          <div className="flex h-32 items-center justify-center rounded-lg border border-line bg-paper-deep/50 p-1.5">
            {originalUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={originalUrl}
                alt={`Original ${item.name}`}
                className="checkerboard h-full w-full rounded object-contain"
              />
            )}
          </div>
          <p className="mt-1 text-center text-xs font-semibold tabular-nums text-ink-soft">{formatBytes(item.size)}</p>
        </div>
        <div>
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
            {result ? `${FORMAT_LABEL[result.format]} result` : "Compressed"}
          </p>
          <div className="relative flex h-32 items-center justify-center overflow-hidden rounded-lg border border-line bg-paper-deep/50 p-1.5">
            {resultUrl && result ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resultUrl}
                alt={`Compressed ${item.name}`}
                className="checkerboard h-full w-full rounded object-contain"
              />
            ) : item.status === "processing" ? (
              <div className="w-full px-2">
                <ProgressBar value={item.progress} label="Compressing" />
              </div>
            ) : item.status === "error" ? (
              <span className="px-2 text-center text-xs text-danger">Could not compress</span>
            ) : (
              <span className="px-2 text-center text-xs text-ink-faint">Not compressed yet</span>
            )}
          </div>
          <p className="mt-1 text-center text-xs font-semibold tabular-nums text-ink-soft">
            {result ? formatBytes(result.size) : "—"}
          </p>
        </div>
      </div>

      {item.status === "error" && item.error && (
        <Alert tone="error" className="mt-3">
          <p>{item.error}</p>
          <button
            type="button"
            onClick={onRetry}
            disabled={busy}
            className="mt-1.5 text-xs font-semibold underline decoration-danger/40 underline-offset-2 disabled:opacity-50"
          >
            Try this file again
          </button>
        </Alert>
      )}

      {result && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
            <span>
              {result.width} × {result.height} px
              {result.width !== item.width || result.height !== item.height ? (
                <span className="text-ink-faint">
                  {" "}
                  (was {item.width} × {item.height})
                </span>
              ) : null}
            </span>
            {result.format !== "png" && (
              <span className="text-ink-faint">Quality {Math.round(result.quality * 100)}%</span>
            )}
            {result.format !== "png" && result.quality < 0.45 && (
              <span className="font-semibold text-accent-deep">Low quality — preview carefully</span>
            )}
          </div>

          {result.warnings.length > 0 && (
            <div className="rounded-lg border border-accent/40 bg-accent-soft/60 px-3 py-2 text-xs leading-relaxed text-accent-deep">
              <button
                type="button"
                className="inline-flex items-center gap-1 font-semibold"
                onClick={() => setShowWarnings((value) => !value)}
                aria-expanded={showWarnings}
              >
                <Icon name="alert" className="h-3.5 w-3.5" />
                {result.warnings.length} note{result.warnings.length === 1 ? "" : "s"} about this result
                <Icon name="chevronDown" className={`h-3.5 w-3.5 transition-transform ${showWarnings ? "rotate-180" : ""}`} />
              </button>
              {showWarnings && (
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {result.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {outdated && (
            <p className="text-xs font-medium text-accent-deep">
              Settings changed since this result was made — compress again to apply them.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <Button
              size="sm"
              icon="download"
              onClick={() =>
                downloadBlob(
                  result.blob,
                  replaceExtension(item.name, `.${FORMAT_EXTENSION[result.format]}`).replace(
                    /(\.[^.]+)$/,
                    "-compressed$1",
                  ),
                )
              }
            >
              Download
            </Button>
            <span className="text-xs text-ink-faint">
              {stripExtension(item.name)}-compressed.{FORMAT_EXTENSION[result.format]}
            </span>
          </div>
        </div>
      )}
    </article>
  );
}

export function ImageCompressTool() {
  const [items, setItems] = useState<CompressItem[]>([]);
  const [issues, setIssues] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);

  const [outputChoice, setOutputChoice] = useState<OutputChoice>("same");
  const [mode, setMode] = useState<CompressMode>("quality");
  const [quality, setQuality] = useState(75);
  const [targetValue, setTargetValue] = useState("200");
  const [targetUnit, setTargetUnit] = useState<"KB" | "MB">("KB");
  const [background, setBackground] = useState("#ffffff");

  const [running, setRunning] = useState(false);
  const [lastRunKey, setLastRunKey] = useState<string | null>(null);
  const cancelRef = useRef(false);

  const usingJpegOutput =
    outputChoice === "jpeg" || (outputChoice === "same" && items.some((item) => item.kind === "jpeg"));

  const targetBytes = useMemo(() => parseSizeToBytes(targetValue, targetUnit), [targetValue, targetUnit]);
  const targetError = mode === "target" && targetBytes === null ? "Enter a target size greater than zero." : null;

  const currentKey = useMemo(
    () =>
      JSON.stringify({
        outputChoice,
        mode,
        quality: mode === "quality" ? quality : null,
        targetBytes: mode === "target" ? targetBytes : null,
        background,
      }),
    [outputChoice, mode, quality, targetBytes, background],
  );

  const doneItems = items.filter((item) => item.status === "done" && item.result);
  const totalOriginalDone = doneItems.reduce((sum, item) => sum + item.size, 0);
  const totalResultDone = doneItems.reduce((sum, item) => sum + (item.result?.size ?? 0), 0);
  const totalReduction = totalOriginalDone > 0 ? percentChange(totalOriginalDone, totalResultDone) : 0;
  const settingsOutdated = lastRunKey !== null && lastRunKey !== currentKey && doneItems.length > 0;

  const addFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setAdding(true);
    setIssues([]);
    const newIssues: string[] = [];

    const existingCount = items.length;
    const room = LIMITS.MAX_BATCH_IMAGES - existingCount;
    let accepted = files;
    if (files.length > room) {
      newIssues.push(
        `You can compress up to ${LIMITS.MAX_BATCH_IMAGES} images at a time. ${Math.max(room, 0)} of ${files.length} selected files were added.`,
      );
      accepted = files.slice(0, Math.max(room, 0));
    }

    for (const file of accepted) {
      try {
        const validated = await validateImageFile(file);
        const info = await inspectImage(file, validated.kind);
        setItems((current) => [
          ...current,
          {
            id: nextId(),
            file,
            kind: validated.kind,
            name: file.name,
            size: file.size,
            width: info.width,
            height: info.height,
            status: "queued",
            progress: 0,
          },
        ]);
      } catch (err) {
        newIssues.push(getErrorMessage(err, `“${file.name}” could not be added.`));
      }
    }

    if (newIssues.length > 0) setIssues(newIssues);
    setAdding(false);
  };

  const removeItem = (id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  };

  const clearAll = () => {
    cancelRef.current = true;
    cancelImageProcessing();
    setRunning(false);
    setItems([]);
    setIssues([]);
    setLastRunKey(null);
  };

  const compressItem = async (item: CompressItem) => {
    setItems((current) =>
      current.map((entry) =>
        entry.id === item.id
          ? { ...entry, status: "processing", progress: 0, error: undefined, result: undefined, runMode: undefined }
          : entry,
      ),
    );

    const format: OutputFormat = outputChoice === "same" ? item.kind : outputChoice;
    try {
      const processed = await processImage(
        item.file,
        item.kind,
        {
          background: format === "jpeg" ? background : null,
          output: { format, quality: quality / 100 },
          targetBytes: mode === "target" ? targetBytes : null,
        },
        (value) => {
          setItems((current) =>
            current.map((entry) => (entry.id === item.id ? { ...entry, progress: value } : entry)),
          );
        },
      );
      if (cancelRef.current) return false;
      setItems((current) =>
        current.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                status: "done",
                progress: 100,
                result: processed,
                runMode: mode,
                error: undefined,
              }
            : entry,
        ),
      );
      return true;
    } catch (err) {
      const cancelled = err instanceof Error && (err as { code?: string }).code === "cancelled";
      if (cancelled) {
        setItems((current) =>
          current.map((entry) =>
            entry.id === item.id && entry.status === "processing"
              ? { ...entry, status: "queued", progress: 0 }
              : entry,
          ),
        );
        return false;
      }
      setItems((current) =>
        current.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                status: "error",
                progress: 0,
                error: getErrorMessage(err, "This image could not be compressed."),
              }
            : entry,
        ),
      );
      return true;
    }
  };

  const handleCompressAll = async () => {
    if (running || items.length === 0 || targetError) return;
    cancelRef.current = false;
    setRunning(true);
    setLastRunKey(currentKey);
    for (const item of items) {
      if (cancelRef.current) break;
      const ok = await compressItem(item);
      if (!ok) break;
    }
    setRunning(false);
  };

  const handleRetry = async (item: CompressItem) => {
    if (running || targetError) return;
    cancelRef.current = false;
    setRunning(true);
    setLastRunKey(currentKey);
    await compressItem(item);
    setRunning(false);
  };

  const handleDownloadAll = async () => {
    const downloads = doneItems
      .filter((item) => item.result)
      .map((item) => ({
        blob: item.result!.blob,
        filename: replaceExtension(item.name, `.${FORMAT_EXTENSION[item.result!.format]}`).replace(
          /(\.[^.]+)$/,
          "-compressed$1",
        ),
      }));
    await downloadBlobsSequentially(downloads);
  };

  const allDone = items.length > 0 && items.every((item) => item.status === "done");

  return (
    <div className="space-y-4">
      {issues.length > 0 && (
        <Alert
          tone="warning"
          title="Some files were not added"
          action={
            <button
              type="button"
              onClick={() => setIssues([])}
              className="text-xs font-semibold underline underline-offset-2"
            >
              Dismiss
            </button>
          }
        >
          <ul className="list-disc space-y-1 pl-4">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </Alert>
      )}

      {items.length === 0 ? (
        <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
          <FileDropzone
            accept={ACCEPT}
            multiple
            onFiles={(files) => void addFiles(files)}
            title={adding ? "Checking images…" : "Drop images here, or tap to choose up to 20"}
            hint="JPG, PNG or WebP · up to 50 MB each · up to 20 images at once"
            icon="compress"
            disabled={adding}
          />
          <ul className="mt-4 grid gap-2 text-sm text-ink-soft sm:grid-cols-3">
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Compress by quality or a target KB/MB size
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Before-and-after preview for every image
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Download one file or all results together
            </li>
          </ul>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
          {/* Settings */}
          <section
            aria-label="Compression settings"
            className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5 lg:sticky lg:top-20"
          >
            <h2 className="font-display text-xl font-semibold text-ink">Compression settings</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-faint">
              These settings apply to every image in the list.
            </p>

            <div className="mt-4">
              <h3 className="text-[13px] font-semibold text-ink">Output format</h3>
              <Segmented
                className="mt-2"
                ariaLabel="Output format"
                size="sm"
                value={outputChoice}
                onChange={(value) => setOutputChoice(value)}
                options={[
                  { value: "same", label: "Keep" },
                  { value: "jpeg", label: "JPG" },
                  { value: "webp", label: "WebP" },
                  { value: "png", label: "PNG" },
                ]}
              />
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                {outputChoice === "same"
                  ? "Each image keeps its own format. JPG and WebP shrink most; PNG is lossless."
                  : outputChoice === "jpeg"
                    ? "JPG gives small files. Transparent areas are filled with the colour below."
                    : outputChoice === "webp"
                      ? "WebP is usually the smallest choice and keeps transparency."
                      : "PNG is lossless and keeps transparency. It rarely gets much smaller without reducing dimensions."}
              </p>
            </div>

            {usingJpegOutput && (
              <div className="mt-3 flex items-center gap-2.5 rounded-lg border border-line bg-paper/70 px-3 py-2 text-xs text-ink-soft">
                <label htmlFor="cmp-bg" className="font-semibold text-ink">
                  JPG background
                </label>
                <input
                  id="cmp-bg"
                  type="color"
                  value={background}
                  onChange={(event) => setBackground(event.target.value)}
                  className="h-7 w-9 cursor-pointer rounded border border-line-strong bg-card p-0.5"
                  aria-label="Background colour for transparent areas in JPG output"
                />
                <span className="font-mono text-[11px] text-ink-faint">{background}</span>
              </div>
            )}

            <div className="mt-5 border-t border-line pt-4">
              <h3 className="text-[13px] font-semibold text-ink">How should it shrink?</h3>
              <Segmented
                className="mt-2"
                ariaLabel="Compression method"
                size="sm"
                value={mode}
                onChange={(value) => setMode(value)}
                options={[
                  { value: "quality", label: "Quality" },
                  { value: "target", label: "Target size" },
                ]}
              />

              {mode === "quality" ? (
                <div className="mt-4">
                  <div className="flex items-center justify-between text-[13px]">
                    <label htmlFor="cmp-quality" className="font-semibold text-ink">
                      Quality
                    </label>
                    <span className="font-mono text-xs font-semibold text-ink tabular-nums">{quality}%</span>
                  </div>
                  <input
                    id="cmp-quality"
                    className="range mt-1"
                    type="range"
                    min={10}
                    max={100}
                    step={1}
                    value={quality}
                    onChange={(event) => setQuality(Number(event.target.value))}
                  />
                  <div className="flex justify-between text-[10px] font-medium uppercase tracking-[0.08em] text-ink-faint">
                    <span>Smallest</span>
                    <span>Best quality</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[40, 60, 75, 85].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setQuality(preset)}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          quality === preset
                            ? "border-brand bg-brand-soft text-brand-deep"
                            : "border-line bg-paper text-ink-soft hover:border-brand/40 hover:text-brand"
                        }`}
                      >
                        {preset}%
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                    60–80% is a good balance for photos and scanned documents. Quality does not change PNG files.
                  </p>
                </div>
              ) : (
                <div className="mt-4">
                  <label htmlFor="cmp-target" className="text-[13px] font-semibold text-ink">
                    Target size per image
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      id="cmp-target"
                      className="input-base tabular-nums"
                      type="number"
                      inputMode="decimal"
                      min={1}
                      step="any"
                      value={targetValue}
                      onChange={(event) => setTargetValue(event.target.value)}
                    />
                    <select
                      aria-label="Target size unit"
                      className="input-base w-auto"
                      value={targetUnit}
                      onChange={(event) => setTargetUnit(event.target.value as "KB" | "MB")}
                    >
                      <option value="KB">KB</option>
                      <option value="MB">MB</option>
                    </select>
                  </div>
                  {targetError ? (
                    <p className="mt-1.5 text-xs font-medium text-danger" role="alert">
                      {targetError}
                    </p>
                  ) : (
                    <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                      Each image gets its own target. The tool keeps the highest quality that fits and, for JPG/WebP,
                      scales the image down only when it has to. PNG images are scaled down because PNG has no quality
                      setting.
                    </p>
                  )}
                </div>
              )}
            </div>

            {settingsOutdated && (
              <Alert tone="warning" className="mt-4">
                Settings changed. Compress again to apply them to the list.
              </Alert>
            )}

            <div className="mt-5 border-t border-line pt-4">
              {running ? (
                <div className="space-y-2.5">
                  <p className="text-xs font-medium text-ink-soft">
                    Compressing {items.filter((item) => item.status === "done").length} of {items.length}…
                  </p>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="x"
                    onClick={() => {
                      cancelRef.current = true;
                      cancelImageProcessing();
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <Button
                    className="w-full"
                    size="lg"
                    icon="compress"
                    onClick={() => void handleCompressAll()}
                    disabled={Boolean(targetError) || items.length === 0}
                  >
                    {doneItems.length > 0 || items.some((item) => item.status === "error")
                      ? "Compress all again"
                      : `Compress ${items.length} image${items.length === 1 ? "" : "s"}`}
                  </Button>
                  {doneItems.length > 1 && (
                    <Button
                      className="w-full"
                      variant="secondary"
                      icon="download"
                      onClick={() => void handleDownloadAll()}
                    >
                      Download all ({doneItems.length})
                    </Button>
                  )}
                  <Button
                    className="w-full"
                    variant="ghost"
                    icon="x"
                    onClick={clearAll}
                  >
                    Clear list
                  </Button>
                </div>
              )}
            </div>

            {doneItems.length > 0 && (
              <dl className="mt-4 space-y-1.5 rounded-xl bg-paper px-3.5 py-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-faint">Compressed</dt>
                  <dd className="font-semibold tabular-nums text-ink">
                    {doneItems.length} of {items.length}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-faint">Total size</dt>
                  <dd className="font-semibold tabular-nums text-ink">
                    {formatBytes(totalOriginalDone)} → {formatBytes(totalResultDone)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-ink-faint">Overall change</dt>
                  <dd className={`font-semibold tabular-nums ${totalReduction < 0 ? "text-ok" : "text-accent-deep"}`}>
                    {formatPercentChange(totalReduction)}
                  </dd>
                </div>
              </dl>
            )}
          </section>

          {/* Queue */}
          <section aria-label="Images to compress" className="space-y-4">
            <FileDropzone
              accept={ACCEPT}
              multiple
              compact
              onFiles={(files) => void addFiles(files)}
              title={adding ? "Checking images…" : "Add more images"}
              hint={`Up to ${LIMITS.MAX_BATCH_IMAGES} images in total · JPG, PNG or WebP · 50 MB each`}
              icon="plus"
              disabled={adding || running}
            />

            {allDone && !settingsOutdated && (
              <Alert tone="success" title="All images are compressed">
                Review each result below, then download the ones you need — or use{" "}
                <strong className="font-semibold">Download all</strong>.
              </Alert>
            )}

            <div className="space-y-3">
              {items.map((item) => (
                <CompressItemCard
                  key={item.id}
                  item={item}
                  outdated={item.status === "done" && lastRunKey !== null && lastRunKey !== currentKey}
                  busy={running}
                  onRemove={() => removeItem(item.id)}
                  onRetry={() => void handleRetry(item)}
                />
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
