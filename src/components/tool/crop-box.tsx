"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import type { CropArea } from "@/lib/image/types";

type Corner = "nw" | "ne" | "sw" | "se";
type DragMode = "move" | Corner | "new";

interface DragState {
  mode: DragMode;
  startX: number;
  startY: number;
  rect: CropArea;
  anchorX: number;
  anchorY: number;
  bounds: DOMRect;
}

const MIN_SIZE = 0.04;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

const HANDLES: Array<{ corner: Corner; className: string }> = [
  { corner: "nw", className: "left-0 top-0 cursor-nwse-resize" },
  { corner: "ne", className: "right-0 top-0 cursor-nesw-resize" },
  { corner: "sw", className: "bottom-0 left-0 cursor-nesw-resize" },
  { corner: "se", className: "bottom-0 right-0 cursor-nwse-resize" },
];

/**
 * Interactive crop overlay. `children` should be an element that defines the
 * image box (an <img> or preview <canvas>); the overlay matches its exact size.
 * Rect coordinates are normalised (0–1) so they map cleanly to full resolution.
 */
export function CropBox({
  rect,
  onChange,
  children,
  disabled = false,
  className,
}: {
  rect: CropArea;
  onChange: (rect: CropArea) => void;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const beginDrag = (mode: DragMode, event: ReactPointerEvent<HTMLElement>) => {
    if (disabled) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    event.preventDefault();
    event.stopPropagation();

    const bounds = wrapper.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;

    const start: DragState = {
      mode,
      startX: event.clientX,
      startY: event.clientY,
      rect: { ...rect },
      anchorX: clamp((event.clientX - bounds.left) / bounds.width, 0, 1),
      anchorY: clamp((event.clientY - bounds.top) / bounds.height, 0, 1),
      bounds,
    };
    setDragging(true);

    const onMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - start.startX) / start.bounds.width;
      const dy = (moveEvent.clientY - start.startY) / start.bounds.height;
      const r = start.rect;

      if (start.mode === "move") {
        onChange({
          ...r,
          x: clamp(r.x + dx, 0, 1 - r.width),
          y: clamp(r.y + dy, 0, 1 - r.height),
        });
        return;
      }

      if (start.mode === "new") {
        const px = clamp(start.anchorX + dx, 0, 1);
        const py = clamp(start.anchorY + dy, 0, 1);
        let x1 = Math.min(start.anchorX, px);
        let x2 = Math.max(start.anchorX, px);
        let y1 = Math.min(start.anchorY, py);
        let y2 = Math.max(start.anchorY, py);

        if (x2 - x1 < MIN_SIZE) {
          if (px >= start.anchorX) x2 = Math.min(1, x1 + MIN_SIZE);
          else x1 = Math.max(0, x2 - MIN_SIZE);
        }
        if (y2 - y1 < MIN_SIZE) {
          if (py >= start.anchorY) y2 = Math.min(1, y1 + MIN_SIZE);
          else y1 = Math.max(0, y2 - MIN_SIZE);
        }
        onChange({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 });
        return;
      }

      let x1 = r.x;
      let y1 = r.y;
      let x2 = r.x + r.width;
      let y2 = r.y + r.height;

      if (start.mode.includes("w")) x1 = clamp(r.x + dx, 0, x2 - MIN_SIZE);
      if (start.mode.includes("e")) x2 = clamp(r.x + r.width + dx, x1 + MIN_SIZE, 1);
      if (start.mode.includes("n")) y1 = clamp(r.y + dy, 0, y2 - MIN_SIZE);
      if (start.mode.includes("s")) y2 = clamp(r.y + r.height + dy, y1 + MIN_SIZE, 1);

      onChange({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 });
    };

    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
      setDragging(false);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  };

  return (
    <div className={cx("flex justify-center rounded-xl border border-line bg-paper-deep/50 p-3", className)}>
      <div ref={wrapperRef} className="relative inline-block max-w-full select-none overflow-hidden rounded-lg bg-white">
        {children}

        <div
          className={cx(
            "absolute inset-0 touch-none",
            disabled ? "cursor-default" : dragging ? "cursor-grabbing" : "cursor-crosshair",
          )}
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) beginDrag("new", event);
          }}
        >
          <div
            className={cx("absolute touch-none border-2 border-white", disabled ? "" : "cursor-move")}
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.width * 100}%`,
              height: `${rect.height * 100}%`,
              boxShadow: "0 0 0 9999px rgba(22, 36, 45, 0.58)",
            }}
            onPointerDown={(event) => beginDrag("move", event)}
          >
            {/* Rule-of-thirds guides */}
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <span className="absolute left-1/3 top-0 h-full w-px bg-white/45" />
              <span className="absolute left-2/3 top-0 h-full w-px bg-white/45" />
              <span className="absolute left-0 top-1/3 h-px w-full bg-white/45" />
              <span className="absolute left-0 top-2/3 h-px w-full bg-white/45" />
            </div>

            {HANDLES.map((handle) => (
              <span
                key={handle.corner}
                aria-hidden="true"
                onPointerDown={(event) => beginDrag(handle.corner, event)}
                className={cx(
                  "absolute h-4 w-4 touch-none rounded-[3px] border-2 border-brand bg-white shadow-[0_1px_4px_rgba(0,0,0,0.35)]",
                  handle.className,
                  disabled && "hidden",
                )}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
