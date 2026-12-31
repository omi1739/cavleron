import { describe, expect, it } from "vitest";
import qrcode from "qrcode-generator";
import { buildQrMatrix, qrToSvg } from "./qr";

describe("buildQrMatrix", () => {
  it("encodes Bangla and other non-Latin text as real UTF-8 bytes", () => {
    // Regression: the ESM build of qrcode-generator has no UTF-8 hook, so its
    // default encoder kept only the low byte of each UTF-16 code unit and
    // Bangla QR codes encoded garbage. Building the matrix installs our encoder.
    const text = "বাংলা টেকসুইকিট ✓";
    const matrix = buildQrMatrix(text, "M");
    expect(matrix.size).toBeGreaterThanOrEqual(21);

    const encoder = (qrcode as unknown as { stringToBytes: (value: string) => number[] }).stringToBytes;
    const bytes = encoder(text);
    expect(bytes).toEqual(Array.from(new TextEncoder().encode(text)));
    expect(new TextDecoder().decode(Uint8Array.from(bytes))).toBe(text);
  });

  it("builds an ASCII matrix of the expected size", () => {
    const matrix = buildQrMatrix("https://student-toolkit.pages.dev/", "M");
    expect(matrix.size).toBeGreaterThanOrEqual(21);
    expect(matrix.size % 4 === 1).toBe(true); // QR module counts are 17 + 4n
    expect(matrix.modules).toHaveLength(matrix.size);
    expect(matrix.modules.every((row) => row.length === matrix.size)).toBe(true);
  });

  it("rejects empty and over-long input with a plain message", () => {
    expect(() => buildQrMatrix("")).toThrow(/Enter some text/);
    expect(() => buildQrMatrix("x".repeat(4001))).toThrow(/too long/);
  });

  it("serialises to SVG with the text escaped", () => {
    const matrix = buildQrMatrix("https://example.com/?a=1&b=2", "L");
    const svg = qrToSvg(matrix, { color: "#111827", background: "#ffffff", margin: 0.1, pixelSize: 240, title: "QR & test" });
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain("QR &amp; test");
    expect(svg).not.toContain("<script");
  });
});
