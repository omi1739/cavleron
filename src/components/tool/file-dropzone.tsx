"use client";

import { useId, useRef, useState, type DragEvent } from "react";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "../icons";

export interface FileDropzoneProps {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  /** Main call to action, e.g. "Choose images". */
  title: string;
  hint?: string;
  icon?: IconName;
  disabled?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Drag-and-drop area with a keyboard-accessible button.
 * Only passes File objects upward — validation happens in the tool.
 */
export function FileDropzone({
  accept,
  multiple = false,
  onFiles,
  title,
  hint,
  icon = "upload",
  disabled = false,
  compact = false,
  className,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const inputId = useId();
  const hintId = `${inputId}-hint`;

  const emit = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    onFiles(Array.from(list));
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    emit(event.dataTransfer?.files ?? null);
  };

  return (
    <div
      className={cx(
        "rounded-2xl border-2 border-dashed transition-colors",
        dragging ? "border-brand bg-brand-soft/70" : "border-line-strong bg-card hover:border-brand/50",
        disabled && "opacity-60",
        className,
      )}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDragging(false);
      }}
      onDrop={onDrop}
    >
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          emit(event.target.files);
          event.target.value = "";
        }}
      />
      <button
        type="button"
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        onClick={() => inputRef.current?.click()}
        className={cx(
          "flex w-full flex-col items-center justify-center gap-2 rounded-2xl text-center focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-brand",
          compact ? "px-4 py-5" : "px-5 py-8 sm:py-10",
        )}
      >
        <span
          className={cx(
            "grid place-items-center rounded-xl border transition-colors",
            compact ? "h-9 w-9" : "h-12 w-12",
            dragging ? "border-brand bg-brand text-white" : "border-brand/20 bg-brand-soft text-brand",
          )}
        >
          <Icon name={icon} className={compact ? "h-[18px] w-[18px]" : "h-5 w-5"} />
        </span>
        <span className={cx("font-semibold text-ink", compact ? "text-sm" : "text-[15px]")}>
          {dragging ? "Drop to add" : title}
        </span>
        {hint && (
          <span id={hintId} className="max-w-md text-xs leading-relaxed text-ink-faint">
            {hint}
          </span>
        )}
      </button>
    </div>
  );
}
