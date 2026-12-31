"use client";

import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { QUAD_CORNER_KEYS, QUAD_CORNER_LABEL, clampPoint, setCorner, type Quad } from "@/lib/scanner/math";

type CornerKey = keyof Quad;

const CORNER_STEP = 0.008;
const CORNER_STEP_BIG = 0.04;

/**
 * Four-corner overlay for manual perspective correction.
 * `children` must be the element whose box is the image (an <img> or a canvas);
 * the overlay matches its exact size. Corner coordinates are normalised (0–1).
 */
export function QuadEditor({
  quad,
  onChange,
  children,
  disabled = false,
  className,
  tone = "light",
}: {
  quad: Quad;
  onChange: (quad: Quad) => void;
  children: ReactNode;
  disabled?: boolean;
  className?: string;
  /** Surface the overlay sits on — "dark" for the full-screen camera editor. */
  tone?: "light" | "dark";
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const quadRef = useRef(quad);
  quadRef.current = quad;

  const moveCornerTo = (corner: CornerKey, clientX: number, clientY: number) => {
    const bounds = wrapperRef.current?.getBoundingClientRect();
    if (!bounds || !bounds.width || !bounds.height) return;
    const point = clampPoint({
      x: (clientX - bounds.left) / bounds.width,
      y: (clientY - bounds.top) / bounds.height,
    });
    onChange(setCorner(quadRef.current, corner, point));
  };

  const beginDrag = (corner: CornerKey, event: ReactPointerEvent<HTMLElement>) => {
    if (disabled) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();

    const onMove = (moveEvent: PointerEvent) => moveCornerTo(corner, moveEvent.clientX, moveEvent.clientY);
    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  };

  const onKeyDown = (corner: CornerKey) => (event: KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    const step = event.shiftKey ? CORNER_STEP_BIG : CORNER_STEP;
    let dx = 0;
    let dy = 0;
    if (event.key === "ArrowLeft") dx = -step;
    else if (event.key === "ArrowRight") dx = step;
    else if (event.key === "ArrowUp") dy = -step;
    else if (event.key === "ArrowDown") dy = step;
    else return;
    event.preventDefault();
    const current = quadRef.current[corner];
    onChange(setCorner(quadRef.current, corner, clampPoint({ x: current.x + dx, y: current.y + dy })));
  };

  const points = QUAD_CORNER_KEYS.map((key) => quad[key]);
  const polygon = points.map((point) => `${(point.x * 100).toFixed(3)},${(point.y * 100).toFixed(3)}`).join(" ");

  return (
    <div
      className={cx(
        "flex justify-center rounded-xl",
        tone === "dark"
          ? "border border-white/15 bg-black/25 p-2.5 sm:p-4"
          : "border border-line bg-paper-deep/50 p-5 sm:p-6",
        className,
      )}
    >
      <div ref={wrapperRef} className="relative inline-block max-w-full select-none rounded-lg bg-white">
        <div className="overflow-hidden rounded-lg">{children}</div>

        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polygon
            points={polygon}
            fill="rgba(12, 107, 82, 0.12)"
            stroke="#0c6b52"
            strokeWidth="0.6"
            vectorEffect="non-scaling-stroke"
          />
          <polygon
            points={polygon}
            fill="none"
            stroke="rgba(255,255,255,0.85)"
            strokeWidth="0.2"
            vectorEffect="non-scaling-stroke"
            strokeDasharray="1.2 1.2"
          />
        </svg>

        {QUAD_CORNER_KEYS.map((corner) => {
          const point = quad[corner];
          return (
            <button
              key={corner}
              type="button"
              disabled={disabled}
              aria-label={`${QUAD_CORNER_LABEL[corner]} — drag, or use the arrow keys to nudge`}
              onPointerDown={(event) => beginDrag(corner, event)}
              onKeyDown={onKeyDown(corner)}
              className={cx(
                "absolute z-10 grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 touch-none place-items-center rounded-full border-2 border-white shadow-[0_2px_10px_rgba(0,0,0,0.45)] transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:h-7 sm:w-7",
                tone === "dark" ? "bg-[#1f9d78]" : "bg-brand/90",
                disabled ? "pointer-events-none opacity-70" : "cursor-grab hover:scale-110 active:cursor-grabbing active:scale-105",
              )}
              style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
