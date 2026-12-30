export type OutputFormat = "jpeg" | "png" | "webp";

/** Normalised crop rectangle in the oriented (rotated + flipped) image space. */
export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Adjustments {
  /** -100 to 100 */
  brightness?: number;
  /** -100 to 100 */
  contrast?: number;
  /** -100 to 100 */
  saturation?: number;
  /** 0 to 100 */
  sharpness?: number;
}

export interface CleanOptions {
  mode: "transparent" | "white";
  /** 0 to 100 — how aggressively paper tones are removed. */
  strength: number;
  /** Crop empty space around the detected ink. */
  autoCrop?: boolean;
}

export interface ImageOpPayload {
  input: ArrayBuffer;
  inputType: string;
  /** Clockwise rotation in degrees (any number; multiples of 90 are lossless). */
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
  crop?: CropArea | null;
  clean?: CleanOptions | null;
  adjust?: Adjustments | null;
  /** Hex colour used to flatten transparency. JPG always flattens (white by default). */
  background?: string | null;
  /** Exact output dimensions. Takes priority over maxWidth / maxHeight. */
  resize?: { width: number; height: number } | null;
  maxWidth?: number | null;
  maxHeight?: number | null;
  output: { format: OutputFormat; quality?: number };
  /** When set, the worker searches for the best quality/resolution that fits this many bytes. */
  targetBytes?: number | null;
}

export interface ImageOpResult {
  buffer: ArrayBuffer;
  mime: string;
  format: OutputFormat;
  size: number;
  width: number;
  height: number;
  /** Dimensions after orientation, cleanup, cropping and exact resize, before target-size scaling. */
  preparedWidth: number;
  preparedHeight: number;
  originalWidth: number;
  originalHeight: number;
  /** Final encoder quality (0–1). Always 1 for PNG. */
  quality: number;
  /** Scale applied on top of the prepared image when meeting a target size (0–1). */
  scale: number;
  targetMet: boolean;
  /** True when meeting the target required a large quality or resolution drop. */
  degraded: boolean;
  warnings: string[];
}

export type ImageWorkerRequest = {
  id: number;
  type: "process";
  payload: ImageOpPayload;
};

export type ImageWorkerResponse =
  | { id: number; type: "progress"; value: number }
  | { id: number; type: "done"; result: ImageOpResult }
  | { id: number; type: "error"; message: string; code?: string };

export const FORMAT_MIME: Record<OutputFormat, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export const FORMAT_LABEL: Record<OutputFormat, string> = {
  jpeg: "JPG",
  png: "PNG",
  webp: "WebP",
};

export const FORMAT_EXTENSION: Record<OutputFormat, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
};
