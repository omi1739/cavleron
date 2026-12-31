"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, ProgressBar } from "@/components/ui";
import { Icon } from "@/components/icons";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { useSinglePdf } from "@/components/pdf/use-single-pdf";
import { formatBytes } from "@/lib/format";
import { getErrorMessage, ToolError } from "@/lib/errors";
import {
  BLANK_COVERAGE_THRESHOLD,
  computeInkStats,
  formatPageSize,
  hasEncryptMarker,
  isBlankCoverage,
  normalizeRotation,
  pageOrientation,
  paperName,
  readPdfVersion,
  type PageOrientation,
} from "@/lib/pdf/insights";
import { releaseCanvas, renderPdfPageToCanvas } from "@/lib/pdf/render";

interface PageInfo {
  pageNumber: number;
  widthPt: number;
  heightPt: number;
  rotation: 0 | 90 | 180 | 270;
  orientation: PageOrientation;
  paper: string | null;
}

interface BlankFinding {
  pageNumber: number;
  coverage: number;
  blank: boolean;
}

const METADATA_FIELDS: Array<{ key: string; label: string; isDate?: boolean }> = [
  { key: "Title", label: "Title" },
  { key: "Author", label: "Author" },
  { key: "Subject", label: "Subject" },
  { key: "Keywords", label: "Keywords" },
  { key: "Creator", label: "Creator" },
  { key: "Producer", label: "Producer" },
  { key: "CreationDate", label: "Created", isDate: true },
  { key: "ModDate", label: "Modified", isDate: true },
];

function formatPdfDate(value: string): string {
  // PDF dates look like D:20260131123045+06'00'. Show something readable when possible.
  const match = /^D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(value);
  if (!match) return value;
  const [, year, month, day, hour, minute] = match;
  if (!month) return year;
  const date = `${year}-${month}-${day ?? "01"}`;
  return hour ? `${date} ${hour}:${minute ?? "00"}` : date;
}

function metadataValue(info: Record<string, unknown>, key: string): string {
  const raw = info[key];
  if (raw === undefined || raw === null) return "";
  if (raw instanceof Date) return raw.toISOString().slice(0, 16).replace("T", " ");
  return String(raw).trim();
}

export function PdfInsightsTool() {
  const { pdf, loading, error: openError, open, clear } = useSinglePdf();
  const [pages, setPages] = useState<PageInfo[]>([]);
  const [readingPages, setReadingPages] = useState(false);
  const [pagesRead, setPagesRead] = useState(0);
  const [metadata, setMetadata] = useState<Record<string, unknown>>({});
  const [fileDetails, setFileDetails] = useState<{ version: string | null; hasEncryptMarker: boolean } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanLabel, setScanLabel] = useState("");
  const [findings, setFindings] = useState<BlankFinding[] | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const cancelRef = useRef(false);
  const taskRef = useRef<{ cancel: () => void } | null>(null);

  useEffect(() => {
    setPages([]);
    setMetadata({});
    setFileDetails(null);
    setFindings(null);
    setScanError(null);
    setScanning(false);
    setReadingPages(false);
    setPagesRead(0);
    if (!pdf) return;
    let cancelled = false;

    void (async () => {
      try {
        const bytes = await pdf.file.arrayBuffer();
        if (!cancelled) {
          const view = new Uint8Array(bytes);
          setFileDetails({ version: readPdfVersion(view), hasEncryptMarker: hasEncryptMarker(view) });
        }
      } catch {
        if (!cancelled) setFileDetails({ version: null, hasEncryptMarker: false });
      }
    })();

    void (async () => {
      try {
        const result = await pdf.doc.getMetadata();
        if (!cancelled) setMetadata(((result?.info as Record<string, unknown>) ?? {}) as Record<string, unknown>);
      } catch {
        if (!cancelled) setMetadata({});
      }
    })();

    setReadingPages(true);
    void (async () => {
      const total = pdf.doc.numPages;
      const collected: PageInfo[] = [];
      for (let pageNumber = 1; pageNumber <= total; pageNumber += 1) {
        if (cancelled) return;
        try {
          const page = await pdf.doc.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 1 });
          const widthPt = Math.round(viewport.width * 100) / 100;
          const heightPt = Math.round(viewport.height * 100) / 100;
          collected.push({
            pageNumber,
            widthPt,
            heightPt,
            rotation: normalizeRotation(page.rotate),
            orientation: pageOrientation(widthPt, heightPt),
            paper: paperName(widthPt, heightPt),
          });
        } catch {
          collected.push({
            pageNumber,
            widthPt: 0,
            heightPt: 0,
            rotation: 0,
            orientation: "portrait",
            paper: null,
          });
        }
        if (cancelled) return;
        if (pageNumber % 5 === 0 || pageNumber === total) {
          setPagesRead(pageNumber);
          setPages(collected.slice());
        }
      }
      if (!cancelled) {
        setPages(collected);
        setReadingPages(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdf]);

  useEffect(
    () => () => {
      cancelRef.current = true;
      try {
        taskRef.current?.cancel();
      } catch {
        // Render already finished.
      }
    },
    [],
  );

  if (!pdf) {
    return (
      <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <FileDropzone
          accept="application/pdf,.pdf"
          onFiles={(files) => {
            if (files[0]) void open(files[0]);
          }}
          title={loading ? "Opening PDF…" : "Drop a PDF here to inspect it, or tap to choose one"}
          hint="PDF only · up to 100 MB · inspected on your device"
          icon="info"
          disabled={loading}
        />
        {openError && (
          <Alert tone="error" title="Could not open this PDF" className="mt-4">
            {openError}
          </Alert>
        )}
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-ink-faint">
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Metadata viewer</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Page-size &amp; orientation checker</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Blank-page detector</span>
        </div>
      </div>
    );
  }

  const pageCount = pdf.doc.numPages;
  const baseName = pdf.name;

  // Group pages by size/orientation for a quick summary.
  const groups: Array<{ key: string; label: string; count: number; pages: number[] }> = [];
  for (const page of pages) {
    const key = `${Math.round(page.widthPt)}x${Math.round(page.heightPt)}@${page.rotation}`;
    const label = `${page.paper ? `${page.paper} ` : ""}${page.widthPt} × ${page.heightPt} pt · ${page.orientation}${page.rotation ? ` · rotated ${page.rotation}°` : ""}`;
    const existing = groups.find((group) => group.key === key);
    if (existing) {
      existing.count += 1;
      existing.pages.push(page.pageNumber);
    } else {
      groups.push({ key, label, count: 1, pages: [page.pageNumber] });
    }
  }

  const selectedFields = METADATA_FIELDS.map((field) => ({
    ...field,
    value: metadataValue(metadata, field.key),
  }));
  const hasAnyMetadata = selectedFields.some((field) => field.value.length > 0);
  const otherKeys = Object.keys(metadata).filter(
    (key) => !METADATA_FIELDS.some((field) => field.key === key) && metadataValue(metadata, key).length > 0,
  );

  const handleScanCancel = () => {
    cancelRef.current = true;
    try {
      taskRef.current?.cancel();
    } catch {
      // Render already finished.
    }
    setScanning(false);
  };

  const scanBlankPages = async () => {
    if (scanning || readingPages) return;
    setScanning(true);
    setScanError(null);
    setFindings(null);
    setScanProgress(0);
    setScanLabel("Preparing blank-page scan…");
    cancelRef.current = false;
    const results: BlankFinding[] = [];
    const analysis = document.createElement("canvas");
    try {
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        if (cancelRef.current) break;
        setScanLabel(`Checking page ${pageNumber} of ${pageCount} for content…`);
        const page = await pdf.doc.getPage(pageNumber);
        const rendered = await renderPdfPageToCanvas(page, {
          dpi: 36,
          whiteBackground: true,
          onTask: (task) => {
            taskRef.current = task;
            if (cancelRef.current && task) task.cancel();
          },
          isCancelled: () => cancelRef.current,
        });
        try {
          if (cancelRef.current) break;
          const maxEdge = 220;
          const ratio = Math.min(1, maxEdge / Math.max(rendered.width, rendered.height));
          analysis.width = Math.max(1, Math.round(rendered.width * ratio));
          analysis.height = Math.max(1, Math.round(rendered.height * ratio));
          const ctx = analysis.getContext("2d", { willReadFrequently: true });
          if (!ctx) throw new ToolError("no-canvas", "Your browser could not prepare the page analysis canvas.");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, analysis.width, analysis.height);
          ctx.drawImage(rendered, 0, 0, analysis.width, analysis.height);
          const image = ctx.getImageData(0, 0, analysis.width, analysis.height);
          const stats = computeInkStats(image.data, analysis.width * analysis.height);
          results.push({
            pageNumber,
            coverage: stats.coverage,
            blank: isBlankCoverage(stats.coverage),
          });
        } finally {
          releaseCanvas(rendered);
          analysis.width = 0;
          analysis.height = 0;
        }
        setScanProgress(Math.round((pageNumber / pageCount) * 100));
      }
      if (!cancelRef.current) setFindings(results);
    } catch (cause) {
      if (!cancelRef.current) {
        setScanError(getErrorMessage(cause, "The blank-page scan could not finish. Try again with fewer pages."));
      }
    } finally {
      taskRef.current = null;
      analysis.width = 0;
      analysis.height = 0;
      setScanning(false);
    }
  };

  const blankPages = findings?.filter((finding) => finding.blank) ?? [];

  return (
    <div className="space-y-4">
      {openError && <Alert tone="error" title="Could not open the new PDF">{openError}</Alert>}
      {scanError && <Alert tone="error" title="Blank-page scan failed">{scanError}</Alert>}

      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-paper text-brand">
            <Icon name="file" className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-ink" title={baseName}>{baseName}</p>
            <p className="text-[11px] text-ink-faint">
              {pageCount} page{pageCount === 1 ? "" : "s"} · {formatBytes(pdf.size)}
            </p>
          </div>
          <button
            type="button"
            disabled={scanning}
            onClick={clear}
            className="rounded text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2 disabled:opacity-50"
          >
            Inspect another PDF
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge tone="brand">PDF {fileDetails?.version ? fileDetails.version : "version unknown"}</Badge>
          <Badge tone="neutral">{pageCount} pages</Badge>
          <Badge tone="neutral">{formatBytes(pdf.size)}</Badge>
          {fileDetails?.hasEncryptMarker && <Badge tone="accent">Encrypted</Badge>}
          {pages.length > 0 && groups.length === 1 && (
            <Badge tone="ok">Uniform page size</Badge>
          )}
          {groups.length > 1 && (
            <Badge tone="accent">{groups.length} different page sizes</Badge>
          )}
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
        <h2 className="text-sm font-bold text-ink">Document metadata</h2>
        <p className="mt-0.5 text-xs text-ink-faint">
          Information stored inside the PDF file. Metadata is written by whatever app created the document and can be
          empty even when the document looks complete.
        </p>
        {hasAnyMetadata ? (
          <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[150px_minmax(0,1fr)]">
            {selectedFields.map((field) => (
              <div key={field.key} className="contents">
                <dt className="text-xs font-semibold text-ink-soft">{field.label}</dt>
                <dd className="break-words text-sm text-ink">
                  {field.value
                    ? field.isDate
                      ? formatPdfDate(field.value)
                      : field.value
                    : <span className="text-ink-faint">Not set</span>}
                </dd>
              </div>
            ))}
            {otherKeys.map((key) => (
              <div key={key} className="contents">
                <dt className="break-words text-xs font-semibold text-ink-soft">{key}</dt>
                <dd className="break-words text-sm text-ink">{metadataValue(metadata, key)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-line-strong bg-paper/60 px-3.5 py-3 text-xs text-ink-soft">
            No document metadata fields are set in this PDF. Many PDFs created by scanners, web tools or re-saved files
            have empty Title, Author and date fields — that is normal and does not mean the file is damaged.
          </p>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-ink">Page sizes &amp; orientation</h2>
            <p className="mt-0.5 text-xs text-ink-faint">Page dimensions include any rotation stored on the page.</p>
          </div>
          {readingPages && (
            <span className="text-xs font-medium text-ink-soft">Reading pages {pagesRead}/{pageCount}…</span>
          )}
        </div>

        {groups.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {groups.map((group) => (
              <li key={group.key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper/60 px-3 py-2 text-xs">
                <span className="font-medium text-ink">{group.label}</span>
                <span className="text-ink-faint">
                  {group.count} page{group.count === 1 ? "" : "s"}
                  {group.count <= 12 ? `: ${group.pages.join(", ")}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}

        {pages.length > 0 && (
          <div className="mt-3 max-h-80 overflow-auto rounded-xl border border-line">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-paper-deep/95 text-[11px] uppercase tracking-wide text-ink-faint">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">Page</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Size</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Paper</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Orientation</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Rotation</th>
                </tr>
              </thead>
              <tbody>
                {pages.map((page) => (
                  <tr key={page.pageNumber} className="border-t border-line text-ink-soft">
                    <td className="px-3 py-1.5 font-semibold text-ink">{page.pageNumber}</td>
                    <td className="px-3 py-1.5">{page.widthPt > 0 ? formatPageSize(page.widthPt, page.heightPt) : "Could not read"}</td>
                    <td className="px-3 py-1.5">{page.paper ?? "Custom"}</td>
                    <td className="px-3 py-1.5 capitalize">{page.orientation}</td>
                    <td className="px-3 py-1.5">{page.rotation}°</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-ink">Blank page detector</h2>
            <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-ink-faint">
              Renders each page at low resolution and measures how many pixels are not white. Pages with at most{" "}
              {(BLANK_COVERAGE_THRESHOLD * 100).toFixed(1)}% ink coverage are flagged as likely blank.
            </p>
          </div>
          {scanning ? (
            <Button variant="secondary" size="sm" icon="x" onClick={handleScanCancel}>Cancel scan</Button>
          ) : (
            <Button icon="ocr" size="sm" onClick={() => void scanBlankPages()} disabled={readingPages}>
              Scan for blank pages
            </Button>
          )}
        </div>

        {scanning && (
          <ProgressBar className="mt-3" value={scanProgress} label={scanLabel || "Scanning pages…"} />
        )}

        <Alert tone="info" className="mt-3">
          This is a helpful estimate, not a final verdict. A page with faint pencil marks, a light background colour or
          a small page number may be flagged; scanned pages with grey paper may be flagged even when they contain text.
          Always preview a page before deleting it in the Page Manager or another editor.
        </Alert>

        {findings && (
          <div className="animate-fade-up mt-3">
            {blankPages.length === 0 ? (
              <p className="rounded-xl border border-ok/30 bg-ok-soft/40 px-3.5 py-3 text-xs font-medium text-ink">
                No likely blank pages found across {findings.length} page{findings.length === 1 ? "" : "s"}.
              </p>
            ) : (
              <div className="rounded-xl border border-accent/40 bg-accent-soft/70 px-3.5 py-3">
                <p className="text-xs font-bold text-accent-deep">
                  {blankPages.length} page{blankPages.length === 1 ? "" : "s"} {blankPages.length === 1 ? "looks" : "look"} blank:{" "}
                  {blankPages.map((finding) => finding.pageNumber).join(", ")}
                </p>
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  {blankPages.map((finding) => (
                    <li key={finding.pageNumber} className="flex items-center justify-between rounded-lg bg-white/60 px-2.5 py-1 text-xs text-ink-soft">
                      <span>Page {finding.pageNumber}</span>
                      <span className="font-mono">{(finding.coverage * 100).toFixed(3)}% ink</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-soft">
                  To remove or keep these pages, open the file in the{" "}
                  <a href="/pdf-page-manager/" className="font-semibold text-brand underline decoration-brand/30 underline-offset-2">
                    PDF Page Manager
                  </a>{" "}
                  and delete the pages you do not need.
                </p>
              </div>
            )}
            {blankPages.length < findings.length && (
              <details className="mt-2 text-xs text-ink-soft">
                <summary className="cursor-pointer font-semibold text-ink-soft">Show ink coverage for all pages</summary>
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  {findings.map((finding) => (
                    <li key={finding.pageNumber} className="flex items-center justify-between rounded-lg border border-line px-2.5 py-1">
                      <span>Page {finding.pageNumber}</span>
                      <span className="font-mono">{(finding.coverage * 100).toFixed(2)}% ink</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
