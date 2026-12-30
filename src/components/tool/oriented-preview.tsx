"use client";

import { useEffect, useRef } from "react";
import { normalizeAngle, rotatedBounds } from "@/lib/image/math";

export interface OrientedPreviewCanvasProps {
  bitmap: ImageBitmap | null;
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
  /** Longest side of the preview canvas in pixels. */
  maxPreview?: number;
  className?: string;
  label?: string;
}

/**
 * Draws a downscaled, rotated/flipped preview of an ImageBitmap onto a canvas.
 * The transform order matches the image worker (flips wrap rotation).
 */
export function OrientedPreviewCanvas({
  bitmap,
  rotate = 0,
  flipH = false,
  flipV = false,
  maxPreview = 1400,
  className,
  label = "Image preview",
}: OrientedPreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bitmap) return;

    const degrees = normalizeAngle(rotate);
    const bounds = rotatedBounds(bitmap.width, bitmap.height, degrees);
    const scale = Math.min(1, maxPreview / Math.max(bounds.width, bounds.height));
    const width = Math.max(1, Math.round(bounds.width * scale));
    const height = Math.max(1, Math.round(bounds.height * scale));
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height / 2);
    if (flipH) ctx.scale(-1, 1);
    if (flipV) ctx.scale(1, -1);
    ctx.rotate((degrees * Math.PI) / 180);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      bitmap,
      (-bitmap.width * scale) / 2,
      (-bitmap.height * scale) / 2,
      bitmap.width * scale,
      bitmap.height * scale,
    );
    ctx.restore();
  }, [bitmap, rotate, flipH, flipV, maxPreview]);

  return <canvas ref={canvasRef} className={className} role="img" aria-label={label} />;
}
