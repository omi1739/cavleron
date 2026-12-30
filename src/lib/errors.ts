/**
 * Centralised error handling.
 * ToolError carries a short code and a message that is safe to show to the user.
 */
export class ToolError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ToolError";
    this.code = code;
  }
}

export const DEFAULT_ERROR_MESSAGE =
  "Something went wrong while processing your file. Please try again.";

export function toToolError(error: unknown, fallback = DEFAULT_ERROR_MESSAGE): ToolError {
  if (error instanceof ToolError) return error;

  if (error instanceof DOMException) {
    if (error.name === "QuotaExceededError") {
      return new ToolError(
        "quota",
        "Your browser ran out of storage space. Remove some saved items or free up device storage and try again.",
      );
    }
    if (error.name === "NotReadableError" || error.name === "NotFoundError") {
      return new ToolError(
        "not-readable",
        "The selected file could not be read. It may have been moved, renamed or is still being downloaded. Please select it again.",
      );
    }
    if (error.name === "SecurityError") {
      return new ToolError(
        "security",
        "The browser blocked access to a file you selected. Please choose the file again from the file picker.",
      );
    }
  }

  if (error instanceof RangeError && /memory|allocation|array buffer/i.test(error.message)) {
    return new ToolError(
      "memory",
      "This file is too large to process on this device. Try a smaller file or close other open tabs and try again.",
    );
  }

  if (error instanceof Error) {
    if (/out of memory|allocation failed/i.test(error.message)) {
      return new ToolError(
        "memory",
        "This file is too large to process on this device. Try a smaller file or close other open tabs and try again.",
      );
    }
    if (/invalid pdf|failed to parse|no pdf header/i.test(error.message)) {
      return new ToolError(
        "invalid-pdf",
        "This PDF could not be read. It may be damaged or not a real PDF file.",
      );
    }
    if (/encrypted|password/i.test(error.message)) {
      return new ToolError(
        "encrypted-pdf",
        "This PDF is password-protected. Remove the password in a PDF app you trust, then add the unlocked copy.",
      );
    }
  }

  return new ToolError("unknown", fallback);
}

export function getErrorMessage(error: unknown, fallback = DEFAULT_ERROR_MESSAGE): string {
  return toToolError(error, fallback).message;
}
