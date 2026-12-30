import { describe, expect, it } from "vitest";
import { ToolError } from "./errors";
import { LIMITS, sniffBytes, validateImageFile, validatePdfFile } from "./files";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff, 0xe0];
const ascii = (text: string) => Array.from(text, (character) => character.charCodeAt(0));

describe("sniffBytes", () => {
  it("recognises JPEG, PNG, WebP and PDF from their magic bytes", () => {
    expect(sniffBytes(new Uint8Array([...JPEG_SIGNATURE, 0, 0]))).toBe("jpeg");
    expect(sniffBytes(new Uint8Array([...PNG_SIGNATURE, 0]))).toBe("png");
    expect(
      sniffBytes(new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP"), 0])),
    ).toBe("webp");
    expect(sniffBytes(new Uint8Array(ascii("%PDF-1.7\n")))).toBe("pdf");
  });

  it("finds a PDF header that is not at byte zero (within 1024 bytes)", () => {
    const bytes = new Uint8Array([...new Array(600).fill(0x20), ...ascii("%PDF-1.4")]);
    expect(sniffBytes(bytes)).toBe("pdf");
  });

  it("ignores a PDF header buried beyond 1024 bytes", () => {
    const bytes = new Uint8Array([...new Array(1100).fill(0x20), ...ascii("%PDF-1.4")]);
    expect(sniffBytes(bytes)).toBe("unknown");
  });

  it("returns unknown for other content and short buffers", () => {
    expect(sniffBytes(new Uint8Array(ascii("hello world")))).toBe("unknown");
    expect(sniffBytes(new Uint8Array([0xff, 0xd8]))).toBe("unknown");
    expect(sniffBytes(new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WAV")]))).toBe("unknown");
    expect(sniffBytes(new Uint8Array())).toBe("unknown");
  });
});

async function expectToolError(promise: Promise<unknown>, code: string): Promise<ToolError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).code).toBe(code);
    return error as ToolError;
  }
  throw new Error(`Expected a ToolError with code ${code}`);
}

describe("validateImageFile", () => {
  it("accepts a real PNG regardless of the declared type", async () => {
    const file = new File([new Uint8Array([...PNG_SIGNATURE, 0, 0, 0])], "photo.bin", { type: "" });
    const result = await validateImageFile(file);
    expect(result).toMatchObject({ kind: "png", extension: "png", mime: "image/png", size: 11 });
  });

  it("rejects an empty file", async () => {
    const file = new File([], "empty.png");
    await expectToolError(validateImageFile(file), "empty-file");
  });

  it("rejects a renamed text file with an image extension", async () => {
    const file = new File([new TextEncoder().encode("not an image")], "fake.jpg", { type: "image/jpeg" });
    const error = await expectToolError(validateImageFile(file), "unsupported-type");
    expect(error.message).toContain("fake.jpg");
  });

  it("enforces the allowed list", async () => {
    const file = new File([new Uint8Array([...PNG_SIGNATURE, 0])], "signature.png");
    const error = await expectToolError(validateImageFile(file, { allowed: ["jpeg"], label: "signature" }), "unsupported-type");
    expect(error.message).toContain("JPG");
  });

  it("enforces the size limit", async () => {
    const file = new File([new Uint8Array([...PNG_SIGNATURE, 1, 2, 3, 4])], "big.png");
    await expectToolError(validateImageFile(file, { maxBytes: 8 }), "too-large");
  });

  it("exposes documented limits", () => {
    expect(LIMITS.MAX_IMAGE_BYTES).toBe(50 * 1024 * 1024);
    expect(LIMITS.MAX_BATCH_IMAGES).toBe(20);
    expect(LIMITS.MAX_IMAGES_TO_PDF).toBe(50);
  });
});

describe("validatePdfFile", () => {
  it("accepts a file that starts with a PDF header and returns its bytes", async () => {
    const bytes = new TextEncoder().encode("%PDF-1.4\n%%EOF\n");
    const file = new File([bytes], "notes.pdf", { type: "application/pdf" });
    const result = await validatePdfFile(file);
    expect(result.size).toBe(bytes.byteLength);
    expect(result.name).toBe("notes.pdf");
    expect(new Uint8Array(result.bytes)).toEqual(bytes);
  });

  it("rejects non-PDF content and empty files", async () => {
    const fake = new File([new TextEncoder().encode("hello")], "fake.pdf");
    await expectToolError(validatePdfFile(fake), "unsupported-type");
    await expectToolError(validatePdfFile(new File([], "empty.pdf")), "empty-file");
  });

  it("enforces the per-file byte limit", async () => {
    const file = new File([new TextEncoder().encode("%PDF-1.4\n")], "big.pdf");
    await expectToolError(validatePdfFile(file, 4), "too-large");
  });
});
