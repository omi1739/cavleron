"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Divider, Field, Segmented, Toggle } from "@/components/ui";
import { downloadBlob } from "@/lib/download";

type CanvasPreset = "square" | "story" | "landscape" | "a4" | "custom";
type FontChoice = "sans" | "serif" | "bengali";
type AlignChoice = "left" | "center" | "right";
type ExportFormat = "png" | "jpeg" | "webp";

const PRESETS: Array<{ id: CanvasPreset; label: string; width: number; height: number }> = [
  { id: "square", label: "Square (1080×1080)", width: 1080, height: 1080 },
  { id: "story", label: "Story (1080×1920)", width: 1080, height: 1920 },
  { id: "landscape", label: "Wide (1280×720)", width: 1280, height: 720 },
  { id: "a4", label: "A4 (1240×1754)", width: 1240, height: 1754 },
  { id: "custom", label: "Custom", width: 1080, height: 1080 },
];

const THEMES = [
  { label: "Paper", bg: "#f7f4ee", fg: "#18181b" },
  { label: "Clean white", bg: "#ffffff", fg: "#111827" },
  { label: "Deep forest", bg: "#0c4a3a", fg: "#f4f7f5" },
  { label: "Midnight", bg: "#111827", fg: "#f9fafb" },
  { label: "Warm sand", bg: "#f5ead6", fg: "#3f2e1f" },
] as const;

function fontFamilyFor(choice: FontChoice): string {
  if (choice === "serif") return 'var(--font-newsreader), Georgia, "Noto Sans Bengali", serif';
  if (choice === "bengali") return 'var(--font-bengali), "Noto Sans Bengali", sans-serif';
  return 'var(--font-manrope), "Noto Sans Bengali", system-ui, sans-serif';
}

function resolveCanvasFont(choice: FontChoice): string {
  if (typeof window === "undefined") return "sans-serif";
  const styles = getComputedStyle(document.documentElement);
  const manrope = styles.getPropertyValue("--font-manrope").trim();
  const newsreader = styles.getPropertyValue("--font-newsreader").trim();
  const bengali = styles.getPropertyValue("--font-bengali").trim();
  if (choice === "serif") return [newsreader, "Georgia", bengali, "serif"].filter(Boolean).join(", ");
  if (choice === "bengali") return [bengali, "Noto Sans Bengali", manrope, "sans-serif"].filter(Boolean).join(", ");
  return [manrope, bengali, "system-ui", "sans-serif"].filter(Boolean).join(", ");
}

function wrapCanvasLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (paragraph.trim() === "") {
      lines.push("");
      continue;
    }
    const words = paragraph.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          // Break a single very long word by character.
          let chunk = "";
          for (const ch of Array.from(word)) {
            if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export function TextToImageTool() {
  const [text, setText] = useState("Education is the most powerful weapon.\n\nশিক্ষাই জাতির মেরুদণ্ড।");
  const [footer, setFooter] = useState("");
  const [preset, setPreset] = useState<CanvasPreset>("square");
  const [customWidth, setCustomWidth] = useState(1080);
  const [customHeight, setCustomHeight] = useState(1080);
  const [fontChoice, setFontChoice] = useState<FontChoice>("sans");
  const [fontSize, setFontSize] = useState(52);
  const [lineHeight, setLineHeight] = useState(1.45);
  const [padding, setPadding] = useState(96);
  const [align, setAlign] = useState<AlignChoice>("center");
  const [bold, setBold] = useState(false);
  const [bgColor, setBgColor] = useState("#f7f4ee");
  const [textColor, setTextColor] = useState("#18181b");
  const [showBorder, setShowBorder] = useState(true);
  const [format, setFormat] = useState<ExportFormat>("png");
  const [fontsReady, setFontsReady] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const dimensions = useMemo(() => {
    if (preset === "custom") {
      return {
        width: Math.max(200, Math.min(4000, Math.round(customWidth) || 1080)),
        height: Math.max(200, Math.min(4000, Math.round(customHeight) || 1080)),
      };
    }
    const found = PRESETS.find((item) => item.id === preset) ?? PRESETS[0];
    return { width: found.width, height: found.height };
  }, [preset, customWidth, customHeight]);

  useEffect(() => {
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => setFontsReady((value) => value + 1));
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, dimensions.width, dimensions.height);

    if (showBorder) {
      const inset = Math.max(24, Math.min(padding * 0.45, 56));
      ctx.save();
      ctx.strokeStyle = textColor;
      ctx.globalAlpha = 0.2;
      ctx.lineWidth = Math.max(2, Math.round(Math.min(dimensions.width, dimensions.height) * 0.003));
      ctx.strokeRect(inset, inset, dimensions.width - inset * 2, dimensions.height - inset * 2);
      ctx.restore();
    }

    const family = resolveCanvasFont(fontChoice);
    const weight = bold ? 700 : 500;
    ctx.font = `${weight} ${fontSize}px ${family}`;
    ctx.fillStyle = textColor;
    ctx.textBaseline = "top";
    ctx.textAlign = align;

    const maxWidth = Math.max(100, dimensions.width - padding * 2);
    const lines = wrapCanvasLines(ctx, text || " ", maxWidth);
    const linePx = fontSize * lineHeight;
    const totalTextHeight = lines.length * linePx;
    const footerReserve = footer.trim() ? fontSize * 1.4 : 0;
    const usableHeight = dimensions.height - padding * 2 - footerReserve;
    let startY = padding + Math.max(0, (usableHeight - totalTextHeight) / 2);

    const anchorX =
      align === "left" ? padding : align === "right" ? dimensions.width - padding : dimensions.width / 2;

    for (const line of lines) {
      if (line) ctx.fillText(line, anchorX, startY, maxWidth);
      startY += linePx;
    }

    if (footer.trim()) {
      const footerSize = Math.max(18, Math.round(fontSize * 0.45));
      ctx.save();
      ctx.font = `500 ${footerSize}px ${family}`;
      ctx.globalAlpha = 0.72;
      ctx.textAlign = align;
      ctx.textBaseline = "bottom";
      ctx.fillText(footer.trim(), anchorX, dimensions.height - Math.max(32, padding * 0.65), maxWidth);
      ctx.restore();
    }
  }, [dimensions, text, footer, fontChoice, fontSize, lineHeight, padding, align, bold, bgColor, textColor, showBorder, fontsReady]);

  function handleDownload() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const mime = format === "jpeg" ? "image/jpeg" : format === "webp" ? "image/webp" : "image/png";
    const quality = format === "png" ? undefined : 0.92;
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setExportError("The image could not be created. Please try again.");
          return;
        }
        // Browsers without WebP encoding silently fall back to PNG — never
        // save PNG bytes under a .webp name.
        if (blob.type && blob.type !== mime) {
          setExportError(
            `This browser cannot export ${format.toUpperCase()} files. Choose PNG or JPG instead.`,
          );
          return;
        }
        setExportError(null);
        downloadBlob(blob, `text-image-${dimensions.width}x${dimensions.height}.${format === "jpeg" ? "jpg" : format}`);
      },
      mime,
      quality,
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-5 rounded-2xl border border-line bg-card p-5 shadow-soft sm:p-6">
        <Field label="Text" htmlFor="tti-text" hint="Supports both English and Bangla.">
          <textarea
            id="tti-text"
            rows={5}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Write a quote, notice or note…"
            style={{ fontFamily: fontFamilyFor(fontChoice) }}
            className="w-full rounded-xl border border-line-strong bg-paper px-3.5 py-2.5 text-sm leading-relaxed text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </Field>

        <Field label="Caption / footer (optional)" htmlFor="tti-footer">
          <input
            id="tti-footer"
            type="text"
            value={footer}
            onChange={(event) => setFooter(event.target.value)}
            placeholder="— Author or club name"
            className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </Field>

        <Divider />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Image size preset" htmlFor="tti-preset">
            <select
              id="tti-preset"
              value={preset}
              onChange={(event) => setPreset(event.target.value as CanvasPreset)}
              className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand"
            >
              {PRESETS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Font style">
            <Segmented
              ariaLabel="Font style"
              size="sm"
              value={fontChoice}
              onChange={setFontChoice}
              options={[
                { value: "sans", label: "Sans" },
                { value: "serif", label: "Serif" },
                { value: "bengali", label: "Bangla" },
              ]}
            />
          </Field>
        </div>

        {preset === "custom" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Width (px)" htmlFor="tti-width">
              <input
                id="tti-width"
                type="number"
                min={200}
                max={4000}
                value={customWidth}
                onChange={(event) => setCustomWidth(Number(event.target.value))}
                className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm tabular-nums text-ink outline-none focus:border-brand"
              />
            </Field>
            <Field label="Height (px)" htmlFor="tti-height">
              <input
                id="tti-height"
                type="number"
                min={200}
                max={4000}
                value={customHeight}
                onChange={(event) => setCustomHeight(Number(event.target.value))}
                className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm tabular-nums text-ink outline-none focus:border-brand"
              />
            </Field>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={`Font size: ${fontSize} px`} htmlFor="tti-font-size">
            <input
              id="tti-font-size"
              type="range"
              min={18}
              max={120}
              step={2}
              value={fontSize}
              onChange={(event) => setFontSize(Number(event.target.value))}
              className="w-full accent-brand"
            />
          </Field>
          <Field label={`Line height: ${lineHeight.toFixed(2)}`} htmlFor="tti-line-height">
            <input
              id="tti-line-height"
              type="range"
              min={1.1}
              max={2.2}
              step={0.05}
              value={lineHeight}
              onChange={(event) => setLineHeight(Number(event.target.value))}
              className="w-full accent-brand"
            />
          </Field>
          <Field label={`Padding: ${padding} px`} htmlFor="tti-padding">
            <input
              id="tti-padding"
              type="range"
              min={24}
              max={220}
              step={8}
              value={padding}
              onChange={(event) => setPadding(Number(event.target.value))}
              className="w-full accent-brand"
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <Field label="Alignment">
            <Segmented
              ariaLabel="Text alignment"
              size="sm"
              value={align}
              onChange={setAlign}
              options={[
                { value: "left", label: "Left" },
                { value: "center", label: "Centre" },
                { value: "right", label: "Right" },
              ]}
            />
          </Field>
          <div className="flex flex-wrap gap-5 pb-1">
            <Toggle id="tti-bold" checked={bold} onChange={setBold} label="Bold text" />
            <Toggle id="tti-border" checked={showBorder} onChange={setShowBorder} label="Subtle frame" />
          </div>
        </div>

        <Divider />

        <div className="space-y-3">
          <p className="text-[13px] font-semibold text-ink">Quick colour themes</p>
          <div className="flex flex-wrap gap-2">
            {THEMES.map((theme) => (
              <button
                key={theme.label}
                type="button"
                onClick={() => {
                  setBgColor(theme.bg);
                  setTextColor(theme.fg);
                }}
                className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:border-brand"
              >
                <span
                  className="h-3.5 w-3.5 rounded-full border border-black/15"
                  style={{ backgroundColor: theme.bg }}
                />
                {theme.label}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Background colour" htmlFor="tti-bg">
              <div className="flex items-center gap-2">
                <input
                  id="tti-bg"
                  type="color"
                  value={bgColor}
                  onChange={(event) => setBgColor(event.target.value)}
                  className="h-10 w-12 cursor-pointer rounded-lg border border-line-strong bg-paper p-1"
                />
                <span className="font-mono text-xs uppercase text-ink-soft">{bgColor}</span>
              </div>
            </Field>
            <Field label="Text colour" htmlFor="tti-fg">
              <div className="flex items-center gap-2">
                <input
                  id="tti-fg"
                  type="color"
                  value={textColor}
                  onChange={(event) => setTextColor(event.target.value)}
                  className="h-10 w-12 cursor-pointer rounded-lg border border-line-strong bg-paper p-1"
                />
                <span className="font-mono text-xs uppercase text-ink-soft">{textColor}</span>
              </div>
            </Field>
          </div>
        </div>
      </div>

      <aside className="space-y-4">
        <div className="rounded-2xl border border-line bg-card p-5 shadow-soft">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Preview</p>
            <span className="text-xs tabular-nums text-ink-faint">
              {dimensions.width} × {dimensions.height} px
            </span>
          </div>
          <div className="flex max-h-[420px] items-center justify-center overflow-hidden rounded-xl border border-line bg-paper p-2">
            <canvas
              ref={canvasRef}
              aria-label="Text image preview"
              className="max-h-[400px] w-auto max-w-full rounded-md object-contain shadow-sm"
            />
          </div>

          <div className="mt-4 space-y-3">
            <Field label="Format">
              <Segmented
                ariaLabel="Export format"
                size="sm"
                value={format}
                onChange={(value) => {
                  setFormat(value);
                  setExportError(null);
                }}
                options={[
                  { value: "png", label: "PNG" },
                  { value: "jpeg", label: "JPG" },
                  { value: "webp", label: "WebP" },
                ]}
              />
            </Field>
            {exportError && (
              <Alert tone="warning" title="Export not available">
                {exportError}
              </Alert>
            )}
            <Button className="w-full" icon="download" onClick={handleDownload}>
              Download {format === "jpeg" ? "JPG" : format.toUpperCase()}
            </Button>
          </div>
        </div>
      </aside>
    </div>
  );
}
