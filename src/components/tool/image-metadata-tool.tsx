"use client";

import { useState } from "react";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { Alert, Button, Field } from "@/components/ui";
import { downloadText } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { LIMITS, validateImageFile } from "@/lib/files";
import { formatBytes } from "@/lib/format";
import { useObjectUrl } from "@/lib/hooks/use-object-url";
import {
  aspectRatio,
  formatMetadataFormat,
  megapixels,
  orientationLabel,
  parseImageMetadata,
  printSizeAtDpi,
  type ImageMetadataReport,
} from "@/lib/image/metadata";

interface InspectedFile {
  name: string;
  size: number;
  lastModified: number;
  report: ImageMetadataReport;
}

const DPI_PRESETS = [72, 96, 150, 300] as const;

/** DPI is only meaningful in a sane range — EXIF can store values like 65535. */
function clampDpi(value: number): number {
  if (!Number.isFinite(value)) return 72;
  return Math.min(2400, Math.max(1, Math.round(value)));
}

export function ImageMetadataTool() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<InspectedFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [customDpi, setCustomDpi] = useState(300);
  const [copied, setCopied] = useState(false);

  const previewUrl = useObjectUrl(file);

  async function handleFiles(files: File[]) {
    const selected = files[0];
    if (!selected) return;
    setError(null);
    setResult(null);
    try {
      await validateImageFile(selected);
      const buffer = await selected.arrayBuffer();
      const report = parseImageMetadata(new Uint8Array(buffer));
      setFile(selected);
      setResult({
        name: selected.name,
        size: selected.size,
        lastModified: selected.lastModified,
        report,
      });
      if (report.dpiX && report.dpiX > 0) setCustomDpi(clampDpi(Math.round(report.dpiX)));
    } catch (err) {
      setFile(null);
      setError(getErrorMessage(err, "This image could not be inspected. Try a JPG, PNG or WebP file."));
    }
  }

  function handleReset() {
    setFile(null);
    setResult(null);
    setError(null);
  }

  function buildJsonReport(): string {
    if (!result) return "";
    return JSON.stringify(
      {
        fileName: result.name,
        fileSizeBytes: result.size,
        ...result.report,
        megapixels: Number(megapixels(result.report.width, result.report.height).toFixed(2)),
        aspectRatio: aspectRatio(result.report.width, result.report.height).ratio,
      },
      null,
      2,
    );
  }

  async function handleCopyJson() {
    const json = buildJsonReport();
    if (!json) return;
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted.
    }
  }

  const report = result?.report;
  const ratio = report ? aspectRatio(report.width, report.height) : null;
  const mp = report ? megapixels(report.width, report.height) : 0;
  const printSize = report ? printSizeAtDpi(report.width, report.height, customDpi) : null;

  return (
    <div className="space-y-6">
      <FileDropzone
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        title="Drop an image here or click to choose"
        hint={`JPG, PNG or WebP up to ${formatBytes(LIMITS.MAX_IMAGE_BYTES)}. Read locally from the file bytes — nothing is uploaded.`}
        onFiles={handleFiles}
      />

      {error && (
        <Alert tone="error" title="Could not read image">
          {error}
        </Alert>
      )}

      {result && report && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card px-5 py-3.5 shadow-soft">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{result.name}</p>
              <p className="text-xs text-ink-faint">
                {formatMetadataFormat(report.format)} · {formatBytes(result.size)} · {report.width} × {report.height} px
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={handleCopyJson}>
                {copied ? "Copied JSON" : "Copy JSON"}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                onClick={() => downloadText(buildJsonReport(), `${result.name}-metadata.json`, "application/json")}
              >
                Download JSON
              </Button>
              <Button variant="ghost" size="sm" onClick={handleReset}>
                Clear
              </Button>
            </div>
          </div>

          {report.gps && (
            <Alert tone="warning" title="Location data (GPS) is embedded in this image">
              This file stores coordinates ({report.gps.latitude.toFixed(6)}, {report.gps.longitude.toFixed(6)}). Before
              sharing publicly, re-save the image through the Image Format Converter or Image Compression tool to strip
              metadata.
            </Alert>
          )}

          {report.warnings.map((warning) => (
            <Alert key={warning} tone="warning">
              {warning}
            </Alert>
          ))}

          <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
            <div className="rounded-2xl border border-line bg-card p-4 shadow-soft">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Preview</p>
              <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-line bg-paper">
                {previewUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewUrl} alt={result.name} className="max-h-full max-w-full object-contain" />
                )}
              </div>
            </div>

            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <StatCard label="Dimensions" value={`${report.width} × ${report.height} px`} />
                <StatCard label="Megapixels" value={`${mp.toFixed(2)} MP`} />
                <StatCard label="Aspect ratio" value={ratio ? ratio.ratio : "—"} sub={ratio ? `${ratio.decimal.toFixed(2)} : 1` : undefined} />
                <StatCard label="File size" value={formatBytes(result.size)} />
                <StatCard label="Format" value={formatMetadataFormat(report.format)} />
                <StatCard label="Colour mode" value={report.colorMode ?? "Unknown"} sub={report.bitDepth ? `${report.bitDepth}-bit per channel` : undefined} />
                <StatCard
                  label="Embedded DPI"
                  value={report.dpiX ? `${report.dpiX} × ${report.dpiY ?? report.dpiX}` : "Not stored"}
                />
                <StatCard label="Orientation" value={orientationLabel(report.orientation)} />
              </div>

              <div className="rounded-2xl border border-line bg-card p-5 shadow-soft">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <Field label="Print size calculator (DPI)" htmlFor="meta-dpi" className="w-full max-w-[200px]">
                    <input
                      id="meta-dpi"
                      type="number"
                      min={1}
                      max={2400}
                      value={customDpi}
                      onChange={(event) => setCustomDpi(clampDpi(Number(event.target.value) || 72))}
                      className="h-9 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm tabular-nums text-ink outline-none focus:border-brand"
                    />
                  </Field>
                  <div className="flex flex-wrap gap-1.5">
                    {DPI_PRESETS.map((dpi) => (
                      <button
                        key={dpi}
                        type="button"
                        onClick={() => setCustomDpi(dpi)}
                        className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                          customDpi === dpi
                            ? "border-brand bg-brand-soft text-brand-deep"
                            : "border-line-strong bg-paper text-ink-soft hover:text-ink"
                        }`}
                      >
                        {dpi} DPI
                      </button>
                    ))}
                  </div>
                </div>
                {printSize && (
                  <p className="mt-3 text-sm text-ink-soft">
                    At <span className="font-semibold text-ink">{customDpi} DPI</span>, this image prints at{" "}
                    <span className="font-semibold tabular-nums text-ink">
                      {printSize.inchesW.toFixed(2)} × {printSize.inchesH.toFixed(2)} in
                    </span>{" "}
                    (
                    <span className="font-semibold tabular-nums text-ink">
                      {printSize.cmW.toFixed(1)} × {printSize.cmH.toFixed(1)} cm
                    </span>
                    ).
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-line bg-card p-5 shadow-soft">
                <h2 className="mb-3 text-sm font-semibold text-ink">
                  Embedded EXIF &amp; text metadata ({report.fields.length})
                </h2>
                {report.fields.length === 0 ? (
                  <p className="text-sm text-ink-soft">
                    No EXIF or text metadata fields were found in this image. Screenshots and re-saved web images
                    usually have their metadata stripped.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <tbody className="divide-y divide-line">
                        {report.fields.map((field) => (
                          <tr key={field.label}>
                            <th scope="row" className="w-44 py-2 pr-4 font-semibold text-ink-soft">
                              {field.label}
                            </th>
                            <td className="break-words py-2 font-mono text-xs text-ink">{field.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line bg-card p-3.5 shadow-soft">
      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint">{label}</p>
      <p className="mt-1 truncate text-sm font-bold tabular-nums text-ink" title={value}>
        {value}
      </p>
      {sub && <p className="mt-0.5 text-xs text-ink-faint">{sub}</p>}
    </div>
  );
}
