"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, ProgressBar, Segmented, Toggle } from "@/components/ui";
import { Icon } from "@/components/icons";
import { PdfThumbnail } from "@/components/pdf/pdf-thumbnail";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { useSinglePdf } from "@/components/pdf/use-single-pdf";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage, ToolError } from "@/lib/errors";
import { formatBytes, stripExtension } from "@/lib/format";
import { inspectImage, validateImageFile } from "@/lib/files";
import { cancelPdfProcessing, annotatePdf } from "@/lib/pdf/client";
import {
  ANNOTATION_LIMITS,
  cleanAnnotationText,
  findUnsupportedCharacters,
  isStandardFontSafe,
  parseAnnotationPages,
} from "@/lib/pdf/annotate";
import { formatPageRanges } from "@/lib/pdf/pages";
import type {
  AnnotatePdfPayload,
  AnnotationStamp,
  ImageStampSpec,
  PageNumberSpec,
  PdfAnchor,
  RectStampSpec,
  TextStampSpec,
  WatermarkSpec,
} from "@/lib/pdf/types";

type AnnotateTab = "watermark" | "numbers" | "text" | "shape" | "image";

interface DraftTextStamp {
  id: string;
  kind: "text";
  page: number;
  text: string;
  xPct: number;
  yPct: number;
  fontSize: number;
  colorHex: string;
  maxWidthPct: number;
}

interface DraftRectStamp {
  id: string;
  kind: "rect";
  page: number;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  strokeHex: string;
  strokeWidth: number;
  fillHex: string | null;
  fillOpacity: number;
  label: string;
}

interface DraftImageStamp {
  id: string;
  kind: "image";
  page: number;
  xPct: number;
  yPct: number;
  wPct: number;
  opacity: number;
  bytes: ArrayBuffer;
  fileKind: "jpeg" | "png";
  fileName: string;
  width: number;
  height: number;
}

type DraftStamp = DraftTextStamp | DraftRectStamp | DraftImageStamp;

const ANCHORS: Array<{ value: PdfAnchor; label: string }> = [
  { value: "top-left", label: "Top left" },
  { value: "top-center", label: "Top centre" },
  { value: "top-right", label: "Top right" },
  { value: "middle-left", label: "Middle left" },
  { value: "center", label: "Centre" },
  { value: "middle-right", label: "Middle right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-center", label: "Bottom centre" },
  { value: "bottom-right", label: "Bottom right" },
];

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function unsupportedMessage(chars: string[]): string {
  return `Annotations use the PDF built-in font, which only supports English / Latin characters. Remove: ${chars.join(" ")}. For Bangla text, create a PDF with Text to PDF or add Bangla as an image.`;
}

export function PdfAnnotateTool() {
  const { pdf, loading, error: openError, open, clear } = useSinglePdf();
  const [tab, setTab] = useState<AnnotateTab>("watermark");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; size: number; pageCount: number } | null>(null);

  // Watermark
  const [wmEnabled, setWmEnabled] = useState(false);
  const [wmText, setWmText] = useState("DRAFT");
  const [wmSize, setWmSize] = useState(60);
  const [wmColor, setWmColor] = useState("#c92a2a");
  const [wmOpacity, setWmOpacity] = useState(0.18);
  const [wmAngle, setWmAngle] = useState(45);
  const [wmTile, setWmTile] = useState(false);
  const [wmPages, setWmPages] = useState("all");

  // Page numbers
  const [pnEnabled, setPnEnabled] = useState(false);
  const [pnFormat, setPnFormat] = useState("Page {n} of {total}");
  const [pnAnchor, setPnAnchor] = useState<PdfAnchor>("bottom-center");
  const [pnSize, setPnSize] = useState(11);
  const [pnColor, setPnColor] = useState("#1a1a1a");
  const [pnMargin, setPnMargin] = useState(12);
  const [pnStart, setPnStart] = useState(1);
  const [pnPages, setPnPages] = useState("all");

  // Stamps
  const [stamps, setStamps] = useState<DraftStamp[]>([]);
  const [textStamp, setTextStamp] = useState({
    text: "Approved",
    page: 1,
    xPct: 10,
    yPct: 10,
    fontSize: 18,
    colorHex: "#1d4ed8",
    maxWidthPct: 80,
  });
  const [shapeMode, setShapeMode] = useState<"outline" | "highlight" | "filled">("outline");
  const [shapeStamp, setShapeStamp] = useState({
    page: 1,
    xPct: 10,
    yPct: 40,
    wPct: 40,
    hPct: 12,
    colorHex: "#ffd43b",
    strokeWidth: 1.5,
    fillOpacity: 0.35,
  });
  const [imageFields, setImageFields] = useState({ page: 1, xPct: 62, yPct: 74, wPct: 28, opacity: 1 });
  const [imageFile, setImageFile] = useState<{ file: File; kind: "jpeg" | "png"; name: string } | null>(null);
  const [stampMessage, setStampMessage] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setWmEnabled(false);
    setPnEnabled(false);
    setStamps([]);
    setResult(null);
    setError(null);
    setStampMessage(null);
    setTextStamp((current) => ({ ...current, page: 1 }));
    setShapeStamp((current) => ({ ...current, page: 1 }));
    setImageFields((current) => ({ ...current, page: 1 }));
  }, [pdf?.name, pdf?.size]);

  useEffect(
    () => () => {
      cancelPdfProcessing();
    },
    [],
  );

  const markChanged = () => {
    setResult(null);
    setError(null);
  };

  if (!pdf) {
    return (
      <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <FileDropzone
          accept="application/pdf,.pdf"
          onFiles={(files) => {
            if (files[0]) void open(files[0]);
          }}
          title={loading ? "Opening PDF…" : "Drop a PDF here to annotate it, or tap to choose one"}
          hint="PDF only · up to 100 MB · everything stays on your device"
          icon="annotate"
          disabled={loading}
        />
        {openError && (
          <Alert tone="error" title="Could not open this PDF" className="mt-4">
            {openError}
          </Alert>
        )}
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-ink-faint">
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Text watermarks &amp; page numbers</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Text notes, boxes &amp; highlights</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Signatures and images (PNG / JPG)</span>
        </div>
      </div>
    );
  }

  const pageCount = pdf.doc.numPages;
  const baseName = stripExtension(pdf.name) || "document";
  const safePageCount = Math.max(1, pageCount);

  const wmParsed = wmEnabled ? parseAnnotationPages(wmPages, pageCount) : { pages: "all" as const, error: null };
  const pnParsed = pnEnabled ? parseAnnotationPages(pnPages, pageCount) : { pages: "all" as const, error: null };

  const addStamp = (stamp: DraftStamp) => {
    if (stamps.length >= ANNOTATION_LIMITS.MAX_STAMPS) {
      setStampMessage(`You can add up to ${ANNOTATION_LIMITS.MAX_STAMPS} individual annotations at a time.`);
      return;
    }
    setStamps((current) => [...current, stamp]);
    setStampMessage(null);
    markChanged();
  };

  const removeStamp = (id: string) => {
    setStamps((current) => current.filter((stamp) => stamp.id !== id));
    markChanged();
  };

  const addTextStamp = () => {
    const text = cleanAnnotationText(textStamp.text, ANNOTATION_LIMITS.MAX_STAMP_TEXT_LENGTH);
    if (!text) {
      setStampMessage("Enter the annotation text first.");
      return;
    }
    if (!isStandardFontSafe(text)) {
      setStampMessage(unsupportedMessage(findUnsupportedCharacters(text)));
      return;
    }
    const page = Math.round(clampNumber(textStamp.page, 1, pageCount, 1));
    addStamp({
      id: `text-${Date.now()}-${Math.random()}`,
      kind: "text",
      page,
      text,
      xPct: clampNumber(textStamp.xPct, 0, 96, 10),
      yPct: clampNumber(textStamp.yPct, 0, 96, 10),
      fontSize: clampNumber(textStamp.fontSize, 5, 200, 16),
      colorHex: textStamp.colorHex,
      maxWidthPct: clampNumber(textStamp.maxWidthPct, 5, 100, 80),
    });
  };

  const addShapeStamp = () => {
    const page = Math.round(clampNumber(shapeStamp.page, 1, pageCount, 1));
    const xPct = clampNumber(shapeStamp.xPct, 0, 99, 10);
    const yPct = clampNumber(shapeStamp.yPct, 0, 99, 40);
    const wPct = clampNumber(shapeStamp.wPct, 1, 100 - xPct, 40);
    const hPct = clampNumber(shapeStamp.hPct, 1, 100 - yPct, 12);
    const base = {
      id: `rect-${Date.now()}-${Math.random()}`,
      kind: "rect" as const,
      page,
      xPct,
      yPct,
      wPct,
      hPct,
      colorHex: shapeStamp.colorHex,
      strokeWidth: clampNumber(shapeStamp.strokeWidth, 0, 20, 1.5),
      fillOpacity: clampNumber(shapeStamp.fillOpacity, 0.05, 1, 0.35),
    };
    if (shapeMode === "outline") {
      addStamp({ ...base, strokeHex: base.colorHex, fillHex: null, label: "Outline" });
    } else if (shapeMode === "highlight") {
      addStamp({ ...base, strokeHex: base.colorHex, strokeWidth: 0, fillHex: base.colorHex, fillOpacity: 0.38, label: "Highlight" });
    } else {
      addStamp({ ...base, strokeHex: base.colorHex, fillHex: base.colorHex, label: "Filled box" });
    }
  };

  const pickImageFile = async (file: File | undefined) => {
    if (!file) return;
    setStampMessage(null);
    try {
      const validated = await validateImageFile(file, {
        allowed: ["jpeg", "png"],
        maxBytes: ANNOTATION_LIMITS.MAX_IMAGE_BYTES,
        label: "signature or image",
      });
      if (validated.kind !== "jpeg" && validated.kind !== "png") {
        throw new ToolError("unsupported-image", "Choose a PNG or JPG image for annotations.");
      }
      await inspectImage(file, validated.kind);
      setImageFile({ file, kind: validated.kind, name: validated.name });
    } catch (cause) {
      setImageFile(null);
      setStampMessage(getErrorMessage(cause, "This image could not be added."));
      if (imageInputRef.current) imageInputRef.current.value = "";
    }
  };

  const addImageStamp = async () => {
    if (!imageFile) {
      setStampMessage("Choose a PNG or JPG signature / image first.");
      return;
    }
    try {
      const bytes = await imageFile.file.arrayBuffer();
      const dimensions = await inspectImage(imageFile.file, imageFile.kind);
      const page = Math.round(clampNumber(imageFields.page, 1, pageCount, 1));
      addStamp({
        id: `image-${Date.now()}-${Math.random()}`,
        kind: "image",
        page,
        xPct: clampNumber(imageFields.xPct, 0, 95, 62),
        yPct: clampNumber(imageFields.yPct, 0, 95, 74),
        wPct: clampNumber(imageFields.wPct, 2, 100, 28),
        opacity: clampNumber(imageFields.opacity, 0.05, 1, 1),
        bytes,
        fileKind: imageFile.kind,
        fileName: imageFile.name,
        width: dimensions.width,
        height: dimensions.height,
      });
      setImageFile(null);
      if (imageInputRef.current) imageInputRef.current.value = "";
    } catch (cause) {
      setStampMessage(getErrorMessage(cause, "The image could not be read."));
    }
  };

  const validateBeforeRun = (): { payload: Omit<AnnotatePdfPayload, "bytes">; changes: number } | string => {
    const payload: Omit<AnnotatePdfPayload, "bytes"> = {};
    let changes = 0;

    if (wmEnabled) {
      const text = cleanAnnotationText(wmText, ANNOTATION_LIMITS.MAX_TEXT_LENGTH);
      if (!text) return "Enter watermark text or turn the watermark off.";
      if (!isStandardFontSafe(text)) return unsupportedMessage(findUnsupportedCharacters(text));
      if (wmParsed.error) return `Watermark pages: ${wmParsed.error}`;
      const spec: WatermarkSpec = {
        text,
        fontSize: clampNumber(wmSize, ANNOTATION_LIMITS.MIN_FONT_SIZE, ANNOTATION_LIMITS.MAX_FONT_SIZE, 60),
        colorHex: wmColor,
        opacity: clampNumber(wmOpacity, 0.02, 0.9, 0.18),
        angle: clampNumber(wmAngle, -180, 180, 45),
        tile: wmTile,
        pages: wmParsed.pages,
      };
      payload.watermark = spec;
      changes += 1;
    }

    if (pnEnabled) {
      const format = cleanAnnotationText(pnFormat, 120);
      if (!format) return "Enter a page number format or turn page numbers off.";
      if (!isStandardFontSafe(format)) return unsupportedMessage(findUnsupportedCharacters(format));
      if (pnParsed.error) return `Page number pages: ${pnParsed.error}`;
      const spec: PageNumberSpec = {
        format,
        anchor: pnAnchor,
        fontSize: clampNumber(pnSize, 5, 72, 11),
        colorHex: pnColor,
        marginMm: clampNumber(pnMargin, 0, 60, 12),
        pages: pnParsed.pages,
        startAt: Math.round(clampNumber(pnStart, 0, 100000, 1)),
      };
      payload.pageNumbers = spec;
      changes += 1;
    }

    if (stamps.length > 0) {
      payload.stamps = stamps.map((stamp): AnnotationStamp => {
        if (stamp.kind === "text") {
          const spec: TextStampSpec = {
            text: stamp.text,
            page: stamp.page,
            xPct: stamp.xPct,
            yPct: stamp.yPct,
            fontSize: stamp.fontSize,
            colorHex: stamp.colorHex,
            maxWidthPct: stamp.maxWidthPct,
          };
          return { kind: "text", spec };
        }
        if (stamp.kind === "rect") {
          const spec: RectStampSpec = {
            page: stamp.page,
            xPct: stamp.xPct,
            yPct: stamp.yPct,
            wPct: stamp.wPct,
            hPct: stamp.hPct,
            strokeHex: stamp.strokeHex,
            strokeWidth: stamp.strokeWidth,
            fillHex: stamp.fillHex,
            fillOpacity: stamp.fillOpacity,
          };
          return { kind: "rect", spec };
        }
        const spec: ImageStampSpec = {
          page: stamp.page,
          xPct: stamp.xPct,
          yPct: stamp.yPct,
          wPct: stamp.wPct,
          opacity: stamp.opacity,
          // Copy so a second export still has usable bytes (transfer detaches the original).
          bytes: stamp.bytes.slice(0),
          kind: stamp.fileKind,
        };
        return { kind: "image", spec };
      });
      changes += stamps.length;
    }

    if (changes === 0) return "Nothing to apply yet. Turn on a watermark or page numbers, or add an annotation.";
    return { payload, changes };
  };

  const runAnnotate = async () => {
    if (busy) return;
    setError(null);
    setResult(null);
    const checked = validateBeforeRun();
    if (typeof checked === "string") {
      setError(checked);
      return;
    }
    setBusy(true);
    setProgress(0);
    setProgressLabel("Preparing annotations…");
    try {
      const bytes = await pdf.file.arrayBuffer();
      const output = await annotatePdf(
        { ...checked.payload, bytes, title: baseName },
        ({ value, label }) => {
          setProgress(value);
          if (label) setProgressLabel(label);
        },
      );
      setResult({
        blob: output.blob,
        name: `${baseName}-annotated.pdf`,
        size: output.size,
        pageCount: output.pageCount,
      });
    } catch (cause) {
      const cancelled = cause instanceof Error && (cause as { code?: string }).code === "cancelled";
      if (!cancelled) setError(getErrorMessage(cause, "The annotations could not be added to this PDF."));
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = () => {
    cancelPdfProcessing();
    setBusy(false);
  };

  const summarizePages = (pages: "all" | number[] | undefined): string => {
    if (!pages || pages === "all") return "all pages";
    return pages.length <= 6 ? `page${pages.length === 1 ? "" : "s"} ${pages.join(", ")}` : `${pages.length} pages`;
  };

  const pendingItems: string[] = [];
  if (wmEnabled && cleanAnnotationText(wmText)) pendingItems.push(`Watermark “${cleanAnnotationText(wmText, 40)}” on ${summarizePages(wmParsed.pages)}`);
  if (pnEnabled && cleanAnnotationText(pnFormat)) pendingItems.push(`Page numbers (“${cleanAnnotationText(pnFormat, 40)}”) — ${summarizePages(pnParsed.pages)}`);
  if (stamps.length > 0) pendingItems.push(`${stamps.length} individual annotation${stamps.length === 1 ? "" : "s"}`);

  const inputClass = "h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 text-sm text-ink";
  const numClass = "h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 text-sm tabular-nums text-ink";
  const labelClass = "block text-xs font-semibold text-ink";

  return (
    <div className="space-y-4">
      {error && <Alert tone="error" title="Could not apply these annotations">{error}</Alert>}
      {openError && <Alert tone="error" title="Could not open the new PDF">{openError}</Alert>}

      <div className="grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start">
        <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-paper text-brand">
              <Icon name="file" className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink" title={pdf.name}>{pdf.name}</p>
              <p className="text-[11px] text-ink-faint">{pageCount} page{pageCount === 1 ? "" : "s"} · {formatBytes(pdf.size)}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={clear}
              className="rounded text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2 disabled:opacity-50"
            >
              Change PDF
            </button>
          </div>

          <div className="mt-4">
            <Segmented
              ariaLabel="Annotation type"
              size="sm"
              value={tab}
              onChange={(value) => setTab(value)}
              options={[
                { value: "watermark", label: "Watermark" },
                { value: "numbers", label: "Page numbers" },
                { value: "text", label: "Text" },
                { value: "shape", label: "Shapes" },
                { value: "image", label: "Image" },
              ]}
            />
          </div>

          <div className="mt-4 space-y-3">
            {tab === "watermark" && (
              <>
                <Toggle id="wm-enabled" checked={wmEnabled} onChange={(value) => { setWmEnabled(value); markChanged(); }} label="Add a text watermark" />
                <p className="text-xs leading-relaxed text-ink-faint">
                  The watermark is drawn over the existing page content. Use a light opacity so the document stays
                  readable.
                </p>
                <div>
                  <label htmlFor="wm-text" className={labelClass}>Watermark text</label>
                  <input id="wm-text" type="text" value={wmText} onChange={(event) => { setWmText(event.target.value); markChanged(); }} maxLength={ANNOTATION_LIMITS.MAX_TEXT_LENGTH} placeholder="e.g. DRAFT" className={`mt-1 ${inputClass}`} />
                  <p className="mt-1 text-[11px] text-ink-faint">Latin / English characters only (the built-in PDF font has no Bangla glyphs).</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="wm-size" className={labelClass}>Font size (pt)</label>
                    <input id="wm-size" type="number" min={6} max={360} value={wmSize} onChange={(event) => { setWmSize(Number(event.target.value)); markChanged(); }} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="wm-angle" className={labelClass}>Angle (°)</label>
                    <input id="wm-angle" type="number" min={-90} max={90} step={5} value={wmAngle} onChange={(event) => { setWmAngle(Number(event.target.value)); markChanged(); }} className={`mt-1 ${numClass}`} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="wm-color" className={labelClass}>Colour</label>
                    <input id="wm-color" type="color" value={wmColor} onChange={(event) => { setWmColor(event.target.value); markChanged(); }} className="mt-1.5 h-9 w-full cursor-pointer rounded-lg border border-line-strong bg-paper p-1" />
                  </div>
                  <div>
                    <label htmlFor="wm-opacity" className={labelClass}>Opacity <span className="font-mono font-normal text-ink-soft">{Math.round(wmOpacity * 100)}%</span></label>
                    <input id="wm-opacity" type="range" min={0.02} max={0.8} step={0.02} value={wmOpacity} onChange={(event) => { setWmOpacity(Number(event.target.value)); markChanged(); }} className="mt-3 w-full accent-[#0c6b52]" />
                  </div>
                </div>
                <div>
                  <label htmlFor="wm-pages" className={labelClass}>Pages</label>
                  <input id="wm-pages" type="text" value={wmPages} onChange={(event) => { setWmPages(event.target.value); markChanged(); }} placeholder="all or e.g. 1-3, 5" className={`mt-1 ${inputClass}`} />
                  {wmParsed.error ? (
                    <p role="alert" className="mt-1 text-xs font-medium text-danger">{wmParsed.error}</p>
                  ) : (
                    <p className="mt-1 text-[11px] text-ink-faint">
                      {wmParsed.pages === "all" ? `All ${safePageCount} pages` : `Pages ${formatPageRanges(wmParsed.pages)}`}
                    </p>
                  )}
                </div>
                <Toggle id="wm-tile" checked={wmTile} onChange={(value) => { setWmTile(value); markChanged(); }} label="Repeat across the page (diagonal tile)" />
              </>
            )}

            {tab === "numbers" && (
              <>
                <Toggle id="pn-enabled" checked={pnEnabled} onChange={(value) => { setPnEnabled(value); markChanged(); }} label="Add page numbers" />
                <div>
                  <label htmlFor="pn-format" className={labelClass}>Number format</label>
                  <input id="pn-format" type="text" value={pnFormat} onChange={(event) => { setPnFormat(event.target.value); markChanged(); }} maxLength={120} placeholder="Page {n} of {total}" className={`mt-1 ${inputClass}`} />
                  <p className="mt-1 text-[11px] text-ink-faint">
                    Use <code className="rounded bg-paper-deep px-1">{"{n}"}</code> for the page number and{" "}
                    <code className="rounded bg-paper-deep px-1">{"{total}"}</code> for the total pages. Latin / English only.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="pn-anchor" className={labelClass}>Position</label>
                    <select id="pn-anchor" value={pnAnchor} onChange={(event) => { setPnAnchor(event.target.value as PdfAnchor); markChanged(); }} className={`mt-1 ${inputClass}`}>
                      {ANCHORS.map((anchor) => (
                        <option key={anchor.value} value={anchor.value}>{anchor.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="pn-start" className={labelClass}>Start numbering at</label>
                    <input id="pn-start" type="number" min={0} max={100000} value={pnStart} onChange={(event) => { setPnStart(Number(event.target.value)); markChanged(); }} className={`mt-1 ${numClass}`} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="pn-size" className={labelClass}>Size (pt)</label>
                    <input id="pn-size" type="number" min={5} max={72} value={pnSize} onChange={(event) => { setPnSize(Number(event.target.value)); markChanged(); }} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="pn-margin" className={labelClass}>Margin (mm)</label>
                    <input id="pn-margin" type="number" min={0} max={60} value={pnMargin} onChange={(event) => { setPnMargin(Number(event.target.value)); markChanged(); }} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="pn-color" className={labelClass}>Colour</label>
                    <input id="pn-color" type="color" value={pnColor} onChange={(event) => { setPnColor(event.target.value); markChanged(); }} className="mt-1.5 h-9 w-full cursor-pointer rounded-lg border border-line-strong bg-paper p-1" />
                  </div>
                </div>
                <div>
                  <label htmlFor="pn-pages" className={labelClass}>Pages to number</label>
                  <input id="pn-pages" type="text" value={pnPages} onChange={(event) => { setPnPages(event.target.value); markChanged(); }} placeholder="all or e.g. 2-10" className={`mt-1 ${inputClass}`} />
                  {pnParsed.error ? (
                    <p role="alert" className="mt-1 text-xs font-medium text-danger">{pnParsed.error}</p>
                  ) : (
                    <p className="mt-1 text-[11px] text-ink-faint">
                      {pnParsed.pages === "all" ? `All ${safePageCount} pages` : `Pages ${formatPageRanges(pnParsed.pages)}`}
                    </p>
                  )}
                </div>
              </>
            )}

            {tab === "text" && (
              <>
                <p className="text-xs leading-relaxed text-ink-faint">
                  Place a short text note at a position you choose (percentages from the top-left of the chosen page).
                  Latin / English characters only.
                </p>
                <div>
                  <label htmlFor="stamp-text" className={labelClass}>Annotation text</label>
                  <input id="stamp-text" type="text" value={textStamp.text} onChange={(event) => setTextStamp((current) => ({ ...current, text: event.target.value }))} maxLength={ANNOTATION_LIMITS.MAX_STAMP_TEXT_LENGTH} placeholder="e.g. Approved" className={`mt-1 ${inputClass}`} />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="stamp-page" className={labelClass}>Page</label>
                    <input id="stamp-page" type="number" min={1} max={pageCount} value={textStamp.page} onChange={(event) => setTextStamp((current) => ({ ...current, page: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="stamp-x" className={labelClass}>X %</label>
                    <input id="stamp-x" type="number" min={0} max={100} value={textStamp.xPct} onChange={(event) => setTextStamp((current) => ({ ...current, xPct: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="stamp-y" className={labelClass}>Y %</label>
                    <input id="stamp-y" type="number" min={0} max={100} value={textStamp.yPct} onChange={(event) => setTextStamp((current) => ({ ...current, yPct: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="stamp-size" className={labelClass}>Size (pt)</label>
                    <input id="stamp-size" type="number" min={5} max={200} value={textStamp.fontSize} onChange={(event) => setTextStamp((current) => ({ ...current, fontSize: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="stamp-maxw" className={labelClass}>Max width %</label>
                    <input id="stamp-maxw" type="number" min={5} max={100} value={textStamp.maxWidthPct} onChange={(event) => setTextStamp((current) => ({ ...current, maxWidthPct: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="stamp-color" className={labelClass}>Colour</label>
                    <input id="stamp-color" type="color" value={textStamp.colorHex} onChange={(event) => setTextStamp((current) => ({ ...current, colorHex: event.target.value }))} className="mt-1.5 h-9 w-full cursor-pointer rounded-lg border border-line-strong bg-paper p-1" />
                  </div>
                </div>
                <Button variant="secondary" size="sm" icon="plus" onClick={addTextStamp} className="w-full">Add text annotation</Button>
              </>
            )}

            {tab === "shape" && (
              <>
                <p className="text-xs leading-relaxed text-ink-faint">
                  Draw a box outline, a filled highlight strip or a solid rectangle. Positions and sizes are percentages
                  of the chosen page.
                </p>
                <Segmented
                  ariaLabel="Shape style"
                  size="sm"
                  value={shapeMode}
                  onChange={(value) => setShapeMode(value)}
                  options={[
                    { value: "outline", label: "Outline" },
                    { value: "highlight", label: "Highlight" },
                    { value: "filled", label: "Filled box" },
                  ]}
                />
                <div className="grid grid-cols-5 gap-2">
                  <div>
                    <label htmlFor="shape-page" className={labelClass}>Page</label>
                    <input id="shape-page" type="number" min={1} max={pageCount} value={shapeStamp.page} onChange={(event) => setShapeStamp((current) => ({ ...current, page: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="shape-x" className={labelClass}>X %</label>
                    <input id="shape-x" type="number" min={0} max={99} value={shapeStamp.xPct} onChange={(event) => setShapeStamp((current) => ({ ...current, xPct: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="shape-y" className={labelClass}>Y %</label>
                    <input id="shape-y" type="number" min={0} max={99} value={shapeStamp.yPct} onChange={(event) => setShapeStamp((current) => ({ ...current, yPct: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="shape-w" className={labelClass}>W %</label>
                    <input id="shape-w" type="number" min={1} max={100} value={shapeStamp.wPct} onChange={(event) => setShapeStamp((current) => ({ ...current, wPct: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="shape-h" className={labelClass}>H %</label>
                    <input id="shape-h" type="number" min={1} max={100} value={shapeStamp.hPct} onChange={(event) => setShapeStamp((current) => ({ ...current, hPct: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="shape-color" className={labelClass}>Colour</label>
                    <input id="shape-color" type="color" value={shapeStamp.colorHex} onChange={(event) => setShapeStamp((current) => ({ ...current, colorHex: event.target.value }))} className="mt-1.5 h-9 w-full cursor-pointer rounded-lg border border-line-strong bg-paper p-1" />
                  </div>
                  {shapeMode === "outline" && (
                    <div>
                      <label htmlFor="shape-stroke" className={labelClass}>Border (pt)</label>
                      <input id="shape-stroke" type="number" min={0.5} max={20} step={0.5} value={shapeStamp.strokeWidth} onChange={(event) => setShapeStamp((current) => ({ ...current, strokeWidth: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                    </div>
                  )}
                  {shapeMode !== "outline" && (
                    <div>
                      <label htmlFor="shape-opacity" className={labelClass}>Opacity <span className="font-mono font-normal text-ink-soft">{Math.round((shapeMode === "highlight" ? 0.38 : shapeStamp.fillOpacity) * 100)}%</span></label>
                      <input id="shape-opacity" type="range" min={0.1} max={1} step={0.05} disabled={shapeMode === "highlight"} value={shapeMode === "highlight" ? 0.38 : shapeStamp.fillOpacity} onChange={(event) => setShapeStamp((current) => ({ ...current, fillOpacity: Number(event.target.value) }))} className="mt-3 w-full accent-[#0c6b52] disabled:opacity-50" />
                    </div>
                  )}
                </div>
                <p className="text-[11px] leading-relaxed text-ink-faint">
                  {shapeMode === "outline"
                    ? "Draws an unfilled rectangle border — useful for boxing a section or form field."
                    : shapeMode === "highlight"
                      ? "Draws a translucent strip (38% opacity) behind nothing — it sits over the text like a marker highlight. Set Y and H to cover one line."
                      : "Draws a solid rectangle at the opacity you choose. Put it behind nothing, so keep it away from text you need to read."}
                </p>
                <Button variant="secondary" size="sm" icon="plus" onClick={addShapeStamp} className="w-full">Add shape</Button>
              </>
            )}

            {tab === "image" && (
              <>
                <p className="text-xs leading-relaxed text-ink-faint">
                  Add a signature, stamp or logo as a PNG (transparent background works well) or JPG, up to{" "}
                  {formatBytes(ANNOTATION_LIMITS.MAX_IMAGE_BYTES)}.
                </p>
                <div>
                  <label htmlFor="stamp-image" className={labelClass}>Signature or image file</label>
                  <input
                    ref={imageInputRef}
                    id="stamp-image"
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(event) => void pickImageFile(event.target.files?.[0])}
                    className="mt-1 block w-full text-xs text-ink-soft file:mr-2 file:rounded-lg file:border file:border-line-strong file:bg-card file:px-2.5 file:py-2 file:text-xs file:font-semibold file:text-ink"
                  />
                  {imageFile && <p className="mt-1 text-[11px] text-ink-soft">Selected: {imageFile.name} ({imageFile.kind === "png" ? "PNG" : "JPG"})</p>}
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label htmlFor="image-page" className={labelClass}>Page</label>
                    <input id="image-page" type="number" min={1} max={pageCount} value={imageFields.page} onChange={(event) => setImageFields((current) => ({ ...current, page: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="image-x" className={labelClass}>X %</label>
                    <input id="image-x" type="number" min={0} max={100} value={imageFields.xPct} onChange={(event) => setImageFields((current) => ({ ...current, xPct: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="image-y" className={labelClass}>Y %</label>
                    <input id="image-y" type="number" min={0} max={100} value={imageFields.yPct} onChange={(event) => setImageFields((current) => ({ ...current, yPct: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                  <div>
                    <label htmlFor="image-w" className={labelClass}>Width %</label>
                    <input id="image-w" type="number" min={2} max={100} value={imageFields.wPct} onChange={(event) => setImageFields((current) => ({ ...current, wPct: Number(event.target.value) }))} className={`mt-1 ${numClass}`} />
                  </div>
                </div>
                <div>
                  <label htmlFor="image-opacity" className={labelClass}>Opacity <span className="font-mono font-normal text-ink-soft">{Math.round(imageFields.opacity * 100)}%</span></label>
                  <input id="image-opacity" type="range" min={0.05} max={1} step={0.05} value={imageFields.opacity} onChange={(event) => setImageFields((current) => ({ ...current, opacity: Number(event.target.value) }))} className="mt-2 w-full accent-[#0c6b52]" />
                </div>
                <Button variant="secondary" size="sm" icon="plus" onClick={() => void addImageStamp()} className="w-full">Add image to annotations</Button>
              </>
            )}
          </div>

          {stampMessage && <Alert tone="warning" className="mt-3">{stampMessage}</Alert>}

          <div className="mt-4 border-t border-line pt-4">
            {busy ? (
              <div className="space-y-2.5">
                <ProgressBar value={progress} label={progressLabel || "Applying annotations…"} />
                <Button variant="secondary" size="sm" icon="x" onClick={handleCancel}>Cancel</Button>
              </div>
            ) : (
              <Button className="w-full" size="lg" icon="annotate" onClick={() => void runAnnotate()}>
                Apply annotations
              </Button>
            )}
            <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
              Annotations are written into the PDF pages as real page content (not removable comment layers). Text stays
              selectable and the original file on your device is never changed.
            </p>
          </div>

          {result && (
            <div className="animate-fade-up mt-4 rounded-2xl border border-ok/30 bg-ok-soft/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">Annotated PDF is ready</h3>
                <Badge tone="ok">{formatBytes(result.size)}</Badge>
              </div>
              <p className="mt-1.5 text-xs text-ink-soft">{result.pageCount} page{result.pageCount === 1 ? "" : "s"} · {result.name}</p>
              <Button className="mt-3 w-full" icon="download" onClick={() => downloadBlob(result.blob, result.name)}>
                Download annotated PDF
              </Button>
            </div>
          )}
        </section>

        <div className="space-y-4">
          <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
            <h2 className="text-sm font-bold text-ink">Pending changes</h2>
            {pendingItems.length === 0 ? (
              <p className="mt-1.5 text-xs text-ink-faint">
                Nothing selected yet. Choose an annotation type on the left — watermark or page numbers are quick
                one-switch additions, while text, shapes and images are placed individually.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {pendingItems.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-xs text-ink-soft">
                    <Icon name="check" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {stamps.length > 0 && (
            <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
              <h2 className="text-sm font-bold text-ink">Individual annotations <span className="font-medium text-ink-faint">({stamps.length})</span></h2>
              <ul className="mt-2.5 space-y-2">
                {stamps.map((stamp) => (
                  <li key={stamp.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-paper/60 px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-ink">
                        {stamp.kind === "text"
                          ? `Text: “${stamp.text}”`
                          : stamp.kind === "rect"
                            ? `${stamp.label} · ${Math.round(stamp.wPct)}% × ${Math.round(stamp.hPct)}% at ${Math.round(stamp.xPct)}%, ${Math.round(stamp.yPct)}%`
                            : `Image: ${stamp.fileName}`}
                      </span>
                      <span className="block text-[11px] text-ink-faint">
                        Page {stamp.page}
                        {stamp.kind === "image" ? ` · ${stamp.width} × ${stamp.height} px` : ""}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => removeStamp(stamp.id)}
                      className="rounded px-2 py-1 text-[11px] font-semibold text-danger underline decoration-danger/30 underline-offset-2 hover:bg-danger-soft"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
            <h2 className="text-sm font-bold text-ink">Original pages <span className="font-medium text-ink-faint">({pageCount})</span></h2>
            <p className="mt-0.5 text-xs text-ink-faint">
              Previews show the original document. Pending annotations are applied when you press “Apply annotations”.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3 min-[420px]:grid-cols-3 sm:grid-cols-4 xl:grid-cols-5">
              {Array.from({ length: Math.min(pageCount, 30) }, (_, index) => (
                <div key={index + 1} className="relative overflow-hidden rounded-xl border border-line bg-card p-1.5 shadow-card">
                  <div className="flex items-center justify-center rounded-lg bg-paper-deep/60 p-2">
                    <PdfThumbnail doc={pdf.doc} pageNumber={index + 1} width={150} height={160} className="h-[160px] w-full" />
                  </div>
                  <span className="absolute left-2.5 top-2.5 rounded-md bg-ink/80 px-1.5 py-0.5 text-[10px] font-bold text-white">{index + 1}</span>
                  {stamps.some((stamp) => stamp.page === index + 1) && (
                    <span className="absolute right-2.5 top-2.5 rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-bold text-white">edited</span>
                  )}
                </div>
              ))}
            </div>
            {pageCount > 30 && (
              <p className="mt-2 text-xs text-ink-faint">Showing the first 30 pages. Annotations can be placed on any page up to {pageCount}.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
