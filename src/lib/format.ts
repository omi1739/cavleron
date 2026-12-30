/** Small formatting, parsing and filename helpers shared across tools. */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const fixed = value >= 100 ? value.toFixed(0) : value.toFixed(decimals);
  return `${fixed.replace(/\.0+$/, "")} ${units[unitIndex]}`;
}

export function formatDimension(width: number, height: number): string {
  return `${Math.round(width)} × ${Math.round(height)} px`;
}

/** Signed percentage change from original to result (negative = smaller). */
export function percentChange(original: number, result: number): number {
  if (!original) return 0;
  return ((result - original) / original) * 100;
}

export function formatPercentChange(change: number): string {
  if (Math.abs(change) < 0.05) return "0%";
  const sign = change > 0 ? "+" : "−";
  return `${sign}${Math.abs(change).toFixed(Math.abs(change) >= 10 ? 0 : 1).replace(/\.0$/, "")}%`;
}

/** Parse a positive number from user input. Returns null when invalid. */
export function parsePositiveNumber(input: string | number, max = Number.MAX_SAFE_INTEGER): number | null {
  const value = typeof input === "number" ? input : Number(String(input).trim());
  if (!Number.isFinite(value) || value <= 0) return null;
  if (value > max) return null;
  return value;
}

export function parseNonNegativeNumber(input: string | number, max = Number.MAX_SAFE_INTEGER): number | null {
  if (typeof input === "string" && input.trim() === "") return null;
  const value = typeof input === "number" ? input : Number(String(input).trim());
  if (!Number.isFinite(value) || value < 0) return null;
  if (value > max) return null;
  return value;
}

export type SizeUnit = "KB" | "MB";

/** Convert a value in KB/MB to bytes. Returns null for invalid input. */
export function parseSizeToBytes(value: string | number, unit: SizeUnit): number | null {
  const number = parsePositiveNumber(value, unit === "MB" ? 500 : 512_000);
  if (number === null) return null;
  return Math.round(number * (unit === "MB" ? 1024 * 1024 : 1024));
}

/** Remove characters that are unsafe in filenames on common operating systems. */
export function sanitizeFilename(name: string, fallback = "file"): string {
  const withoutPath = name.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const cleaned = withoutPath
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .trim();
  if (!cleaned) return fallback;
  if (cleaned.length > 120) {
    const dot = cleaned.lastIndexOf(".");
    if (dot > 0) {
      const ext = cleaned.slice(dot);
      return `${cleaned.slice(0, Math.max(1, 120 - ext.length))}${ext}`;
    }
    return cleaned.slice(0, 120);
  }
  return cleaned;
}

export function stripExtension(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
}

export function replaceExtension(filename: string, extension: string): string {
  const ext = extension.startsWith(".") ? extension : `.${extension}`;
  const base = stripExtension(filename) || "file";
  return `${base}${ext}`;
}

export function formatDate(timestamp: number | string | Date): string {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
