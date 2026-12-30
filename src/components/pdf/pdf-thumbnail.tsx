"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Spinner } from "@/components/ui";

export interface PdfThumbnailProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  /** Extra clockwise rotation in degrees, added to the page's own rotation. */
  rotation?: number;
  /** Box width in CSS pixels. */
  width?: number;
  /** Box height in CSS pixels. */
  height?: number;
  className?: string;
}

/**
 * Lazily renders one PDF page to a canvas when it scrolls near the viewport.
 * PDF.js is loaded by the parent tool before a document object is available.
 */
export function PdfThumbnail({
  doc,
  pageNumber,
  rotation = 0,
  width = 220,
  height = 260,
  className,
}: PdfThumbnailProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rendering, setRendering] = useState(false);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || visible) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;

    const run = async () => {
      setFailed(false);
      setRendering(true);
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;

        const canvas = canvasRef.current;
        if (!canvas) return;

        const totalRotation = (((page.rotate ?? 0) + rotation) % 360 + 360) % 360;
        const natural = page.getViewport({ scale: 1, rotation: totalRotation });
        const scale = Math.min(width / natural.width, height / natural.height);
        const viewport = page.getViewport({ scale, rotation: totalRotation });
        const dpr = Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);

        const cssWidth = Math.max(1, Math.floor(viewport.width));
        const cssHeight = Math.max(1, Math.floor(viewport.height));
        canvas.width = Math.max(1, Math.floor(cssWidth * dpr));
        canvas.height = Math.max(1, Math.floor(cssHeight * dpr));
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${cssHeight}px`;

        const renderTask = page.render({
          canvas,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        task = renderTask;
        await renderTask.promise;
        if (!cancelled) setRendering(false);
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        if (name === "RenderingCancelledException" || cancelled) return;
        setFailed(true);
        setRendering(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
      try {
        task?.cancel();
      } catch {
        // Rendering had already finished.
      }
    };
  }, [doc, pageNumber, rotation, width, height, visible]);

  return (
    <div
      ref={containerRef}
      className={`flex items-center justify-center overflow-hidden ${className ?? ""}`}
      style={{ width: "100%", height }}
    >
      {failed ? (
        <span className="text-[11px] text-ink-faint">Preview unavailable</span>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            className={`rounded-[3px] bg-white shadow-[0_1px_4px_rgba(22,36,45,0.18)] ${visible && !rendering ? "" : "hidden"}`}
            role="img"
            aria-label={`Page ${pageNumber} preview`}
          />
          {(!visible || rendering) && (
            <span className="inline-flex flex-col items-center gap-1.5 text-[11px] text-ink-faint">
              <Spinner className="h-4 w-4 text-brand" />
              {visible ? "Rendering…" : "Page"}
            </span>
          )}
        </>
      )}
    </div>
  );
}
