"use client";

import JsBarcode from "jsbarcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Divider, Field, Toggle } from "@/components/ui";
import {
  BARCODE_FORMATS,
  barcodeFormatInfo,
  jsbarcodeFormat,
  validateBarcodeValue,
  type BarcodeFormat,
} from "@/lib/barcode";
import { downloadBlob, downloadText } from "@/lib/download";

export function BarcodeTool() {
  const [format, setFormat] = useState<BarcodeFormat>("CODE128");
  const [rawValue, setRawValue] = useState("STK-2026-001");
  const [lineWidth, setLineWidth] = useState(2);
  const [barHeight, setBarHeight] = useState(90);
  const [margin, setMargin] = useState(12);
  const [fontSize, setFontSize] = useState(18);
  const [showText, setShowText] = useState(true);
  const [lineColor, setLineColor] = useState("#111827");
  const [background, setBackground] = useState("#ffffff");
  const [transparent, setTransparent] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const info = useMemo(() => barcodeFormatInfo(format), [format]);
  const validation = useMemo(() => validateBarcodeValue(format, rawValue), [format, rawValue]);

  const checkDigitAdded =
    validation.ok && validation.value !== rawValue.trim() && validation.value !== rawValue.trim().toUpperCase();

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (!validation.ok) {
      svg.replaceChildren();
      setRenderError(null);
      return;
    }
    try {
      JsBarcode(svg, validation.value, {
        format: jsbarcodeFormat(format),
        width: lineWidth,
        height: barHeight,
        displayValue: showText,
        fontSize,
        margin,
        lineColor,
        background: transparent ? "rgba(0,0,0,0)" : background,
      });
      setRenderError(null);
    } catch (error) {
      svg.replaceChildren();
      setRenderError(error instanceof Error ? error.message : "Could not render this barcode.");
    }
  }, [validation, format, lineWidth, barHeight, showText, fontSize, margin, lineColor, background, transparent]);

  function handleFormatChange(next: BarcodeFormat) {
    setFormat(next);
    const nextInfo = barcodeFormatInfo(next);
    setRawValue(nextInfo.placeholder);
  }

  function serializeSvg(): string | null {
    const svg = svgRef.current;
    if (!svg || !validation.ok) return null;
    const serializer = new XMLSerializer();
    let markup = serializer.serializeToString(svg);
    if (!markup.includes("xmlns=")) {
      markup = markup.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
    }
    return markup;
  }

  function handleDownloadSvg() {
    const markup = serializeSvg();
    if (!markup || !validation.ok) return;
    downloadText(markup, `barcode-${format.toLowerCase()}-${validation.value}.svg`, "image/svg+xml;charset=utf-8");
  }

  function handleDownloadPng() {
    const markup = serializeSvg();
    const svg = svgRef.current;
    if (!markup || !svg || !validation.ok) return;
    const widthAttr = Number(svg.getAttribute("width")) || svg.viewBox.baseVal.width || 400;
    const heightAttr = Number(svg.getAttribute("height")) || svg.viewBox.baseVal.height || 160;
    const scale = 3;
    const image = new Image();
    const blob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(widthAttr * scale));
      canvas.height = Math.max(1, Math.round(heightAttr * scale));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        if (!transparent) {
          ctx.fillStyle = background;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((png) => {
          if (png) downloadBlob(png, `barcode-${format.toLowerCase()}-${validation.value}.png`);
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-5 rounded-2xl border border-line bg-card p-5 shadow-soft sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Barcode format" htmlFor="bc-format">
            <select
              id="bc-format"
              value={format}
              onChange={(event) => handleFormatChange(event.target.value as BarcodeFormat)}
              className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            >
              {BARCODE_FORMATS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Value" htmlFor="bc-value" hint={`Up to ${info.maxLength} characters.`}>
            <input
              id="bc-value"
              type="text"
              value={rawValue}
              onChange={(event) => setRawValue(event.target.value)}
              placeholder={info.placeholder}
              className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 font-mono text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            />
          </Field>
        </div>

        <p className="text-xs leading-relaxed text-ink-soft">{info.hint}</p>

        {checkDigitAdded && validation.ok && (
          <Alert tone="info" title="Check digit calculated automatically">
            Encoded value: <span className="font-mono font-semibold">{validation.value}</span>
          </Alert>
        )}

        {!validation.ok && (
          <Alert tone="error" title="Invalid value">
            {validation.error}
          </Alert>
        )}

        {renderError && (
          <Alert tone="error" title="Could not draw barcode">
            {renderError}
          </Alert>
        )}

        <Divider />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={`Bar thickness: ${lineWidth} px`} htmlFor="bc-width">
            <input
              id="bc-width"
              type="range"
              min={1}
              max={5}
              step={0.5}
              value={lineWidth}
              onChange={(event) => setLineWidth(Number(event.target.value))}
              className="w-full accent-brand"
            />
          </Field>
          <Field label={`Bar height: ${barHeight} px`} htmlFor="bc-height">
            <input
              id="bc-height"
              type="range"
              min={30}
              max={180}
              step={5}
              value={barHeight}
              onChange={(event) => setBarHeight(Number(event.target.value))}
              className="w-full accent-brand"
            />
          </Field>
          <Field label={`Quiet margin: ${margin} px`} htmlFor="bc-margin">
            <input
              id="bc-margin"
              type="range"
              min={0}
              max={32}
              step={2}
              value={margin}
              onChange={(event) => setMargin(Number(event.target.value))}
              className="w-full accent-brand"
            />
          </Field>
          <Field label={`Label font size: ${fontSize} px`} htmlFor="bc-font-size">
            <input
              id="bc-font-size"
              type="range"
              min={10}
              max={32}
              step={1}
              value={fontSize}
              disabled={!showText}
              onChange={(event) => setFontSize(Number(event.target.value))}
              className="w-full accent-brand disabled:opacity-40"
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Bar colour" htmlFor="bc-color">
            <div className="flex items-center gap-2">
              <input
                id="bc-color"
                type="color"
                value={lineColor}
                onChange={(event) => setLineColor(event.target.value)}
                className="h-10 w-12 cursor-pointer rounded-lg border border-line-strong bg-paper p-1"
              />
              <span className="font-mono text-xs uppercase text-ink-soft">{lineColor}</span>
            </div>
          </Field>
          <Field label="Background colour" htmlFor="bc-bg">
            <div className="flex items-center gap-2">
              <input
                id="bc-bg"
                type="color"
                value={background}
                disabled={transparent}
                onChange={(event) => setBackground(event.target.value)}
                className="h-10 w-12 cursor-pointer rounded-lg border border-line-strong bg-paper p-1 disabled:opacity-40"
              />
              <span className="font-mono text-xs uppercase text-ink-soft">{transparent ? "None" : background}</span>
            </div>
          </Field>
        </div>

        <div className="flex flex-wrap gap-6">
          <Toggle id="bc-show-text" checked={showText} onChange={setShowText} label="Show readable text below bars" />
          <Toggle id="bc-transparent" checked={transparent} onChange={setTransparent} label="Transparent background" />
        </div>
      </div>

      <aside className="space-y-4">
        <div className="rounded-2xl border border-line bg-card p-5 shadow-soft">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Preview</p>
          <div
            className="flex min-h-[180px] items-center justify-center overflow-x-auto rounded-xl border border-line p-4"
            style={{
              backgroundImage: transparent
                ? "linear-gradient(45deg, #e5e7eb 25%, transparent 25%), linear-gradient(-45deg, #e5e7eb 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e7eb 75%), linear-gradient(-45deg, transparent 75%, #e5e7eb 75%)"
                : undefined,
              backgroundSize: transparent ? "16px 16px" : undefined,
              backgroundPosition: transparent ? "0 0, 0 8px, 8px -8px, -8px 0" : undefined,
              backgroundColor: transparent ? "#ffffff" : background,
            }}
          >
            <svg ref={svgRef} aria-label="Barcode preview" className="max-w-full" />
            {(!validation.ok || renderError) && (
              <p className="text-center text-sm text-ink-faint">Fix the value to preview the barcode.</p>
            )}
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            <Button icon="download" onClick={handleDownloadPng} disabled={!validation.ok || Boolean(renderError)}>
              Download PNG (3× sharp)
            </Button>
            <Button
              variant="secondary"
              icon="download"
              onClick={handleDownloadSvg}
              disabled={!validation.ok || Boolean(renderError)}
            >
              Download SVG (vector)
            </Button>
          </div>
        </div>
      </aside>
    </div>
  );
}
