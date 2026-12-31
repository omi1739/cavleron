import { describe, expect, it } from "vitest";
import {
  aspectRatio,
  formatMetadataFormat,
  megapixels,
  orientationLabel,
  parseImageMetadata,
  printSizeAtDpi,
} from "./metadata";

/* ───────────────────────────── Helpers ───────────────────────────── */

function concat(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function asciiBytes(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

function utf8Bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function be16(value: number): Uint8Array {
  return Uint8Array.from([(value >> 8) & 0xff, value & 0xff]);
}

function be32(value: number): Uint8Array {
  return Uint8Array.from([(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]);
}

function le32(value: number): Uint8Array {
  return Uint8Array.from([value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]);
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  return concat(be32(data.length), asciiBytes(type), data, be32(0));
}

function jpegSegment(marker: number, data: Uint8Array): Uint8Array {
  const length = data.length + 2;
  return concat(Uint8Array.from([0xff, marker, (length >> 8) & 0xff, length & 0xff]), data);
}

/* ───────────────────────────── PNG ───────────────────────────── */

function makePng(width = 800, height = 600): Uint8Array {
  const signature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = concat(be32(width), be32(height), Uint8Array.from([8, 6, 0, 0, 0]));
  const phys = concat(be32(2835), be32(2835), Uint8Array.from([1]));
  const title = concat(asciiBytes("Title"), Uint8Array.from([0]), asciiBytes("Smoke PNG"));
  const author = concat(asciiBytes("Author"), Uint8Array.from([0]), asciiBytes("Test Author"));
  return concat(
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("pHYs", phys),
    pngChunk("tEXt", title),
    pngChunk("tEXt", author),
    pngChunk("iTXt", itxtChunk("Comment", "en", "Unicode ✓ comment")),
    pngChunk("IEND", new Uint8Array()),
  );
}

function itxtChunk(keyword: string, language: string, text: string): Uint8Array {
  return concat(
    asciiBytes(keyword),
    Uint8Array.from([0, 0, 0]),
    utf8Bytes(language),
    Uint8Array.from([0, 0]),
    utf8Bytes(text),
  );
}

/* ───────────────────────────── WebP ───────────────────────────── */

function webpChunk(type: string, data: Uint8Array): Uint8Array {
  const pad = data.length % 2 === 1 ? Uint8Array.from([0]) : new Uint8Array();
  return concat(asciiBytes(type), le32(data.length), data, pad);
}

function makeWebpLossless(width: number, height: number): Uint8Array {
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  const data = concat(Uint8Array.from([0x2f]), le32(bits >>> 0));
  const body = concat(asciiBytes("WEBP"), webpChunk("VP8L", data));
  return concat(asciiBytes("RIFF"), le32(body.length), body);
}

function makeWebpExtended(width: number, height: number, flags: number): Uint8Array {
  const data = new Uint8Array(10);
  data[0] = flags;
  const w = width - 1;
  const h = height - 1;
  data[4] = w & 0xff;
  data[5] = (w >> 8) & 0xff;
  data[6] = (w >> 16) & 0xff;
  data[7] = h & 0xff;
  data[8] = (h >> 8) & 0xff;
  data[9] = (h >> 16) & 0xff;
  const body = concat(asciiBytes("WEBP"), webpChunk("VP8X", data));
  return concat(asciiBytes("RIFF"), le32(body.length), body);
}

/* ───────────────────────────── EXIF / JPEG ───────────────────────────── */

interface TiffEntry {
  tag: number;
  type: number;
  count: number;
  value?: number;
  data?: Uint8Array;
}

function buildTiff(): Uint8Array {
  const buffer = new ArrayBuffer(4096);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  bytes.set([0x49, 0x49]); // "II" little-endian
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);

  let cursor = 8;
  const writeIfd = (entries: TiffEntry[]): number => {
    const base = cursor;
    view.setUint16(base, entries.length, true);
    let extra = base + 2 + entries.length * 12 + 4;
    entries.forEach((entry, index) => {
      const at = base + 2 + index * 12;
      view.setUint16(at, entry.tag, true);
      view.setUint16(at + 2, entry.type, true);
      view.setUint32(at + 4, entry.count, true);
      if (entry.data) {
        view.setUint32(at + 8, extra, true);
        bytes.set(entry.data, extra);
        extra += entry.data.length;
        if (extra % 2 === 1) extra += 1;
      } else if (entry.type === 3) {
        view.setUint16(at + 8, entry.value ?? 0, true);
      } else {
        view.setUint32(at + 8, entry.value ?? 0, true);
      }
    });
    view.setUint32(base + 2 + entries.length * 12, 0, true);
    cursor = extra;
    return base;
  };

  const ascii = (text: string): Uint8Array => concat(asciiBytes(text), Uint8Array.from([0]));
  const rationals = (pairs: Array<[number, number]>): Uint8Array =>
    concat(...pairs.map(([numerator, denominator]) => concat(le32(numerator), le32(denominator))));

  const ifd0 = writeIfd([
    { tag: 0x010f, type: 2, count: 9, data: ascii("SmokeCam") },
    { tag: 0x0110, type: 2, count: 8, data: ascii("Model X") },
    { tag: 0x0112, type: 3, count: 1, value: 6 },
    { tag: 0x011a, type: 5, count: 1, data: rationals([[72, 1]]) },
    { tag: 0x0128, type: 3, count: 1, value: 2 },
    { tag: 0x8769, type: 4, count: 1, value: 0 },
    { tag: 0x8825, type: 4, count: 1, value: 0 },
  ]);
  const exifIfd = writeIfd([
    { tag: 0x829a, type: 5, count: 1, data: rationals([[1, 125]]) },
    { tag: 0x829d, type: 5, count: 1, data: rationals([[28, 10]]) },
    { tag: 0x8827, type: 3, count: 1, value: 200 },
    { tag: 0x9003, type: 2, count: 20, data: ascii("2026:01:02 03:04:05") },
    { tag: 0x920a, type: 5, count: 1, data: rationals([[50, 1]]) },
    { tag: 0xa001, type: 3, count: 1, value: 1 },
    { tag: 0xa434, type: 2, count: 11, data: ascii("Smoke Lens") },
  ]);
  view.setUint32(ifd0 + 2 + 5 * 12 + 8, exifIfd, true);
  const gpsIfd = writeIfd([
    { tag: 0x0001, type: 2, count: 2, data: Uint8Array.from([0x4e, 0x00]) },
    { tag: 0x0002, type: 5, count: 3, data: rationals([[23, 1], [48, 1], [30, 1]]) },
    { tag: 0x0003, type: 2, count: 2, data: Uint8Array.from([0x45, 0x00]) },
    { tag: 0x0004, type: 5, count: 3, data: rationals([[90, 1], [24, 1], [0, 1]]) },
  ]);
  view.setUint32(ifd0 + 2 + 6 * 12 + 8, gpsIfd, true);
  return bytes.slice(0, cursor);
}

function makeJpeg(): Uint8Array {
  const jfif = concat(
    asciiBytes("JFIF\0"),
    Uint8Array.from([1, 1, 1]),
    be16(300),
    be16(300),
    Uint8Array.from([0, 0]),
  );
  const exif = concat(asciiBytes("Exif\0\0"), buildTiff());
  const sof0 = concat(
    Uint8Array.from([8]),
    be16(900),
    be16(1200),
    Uint8Array.from([3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]),
  );
  return concat(
    Uint8Array.from([0xff, 0xd8]),
    jpegSegment(0xe0, jfif),
    jpegSegment(0xe1, exif),
    jpegSegment(0xc0, sof0),
    Uint8Array.from([0xff, 0xd9]),
  );
}

/* ───────────────────────────── Tests ───────────────────────────── */

describe("parseImageMetadata", () => {
  it("reads PNG dimensions, colour type, pHYs DPI and text chunks", () => {
    const report = parseImageMetadata(makePng());
    expect(report.format).toBe("png");
    expect(report.width).toBe(800);
    expect(report.height).toBe(600);
    expect(report.bitDepth).toBe(8);
    expect(report.colorMode).toBe("RGBA");
    expect(report.dpiX).toBeCloseTo(72.01, 2);
    expect(report.dpiY).toBeCloseTo(72.01, 2);
    expect(report.fields).toEqual(
      expect.arrayContaining([
        { label: "Title", value: "Smoke PNG" },
        { label: "Author", value: "Test Author" },
        { label: "Comment", value: "Unicode ✓ comment" },
      ]),
    );
    expect(report.hasExif).toBe(false);
  });

  it("reads WebP lossless dimensions", () => {
    const report = parseImageMetadata(makeWebpLossless(320, 240));
    expect(report.format).toBe("webp");
    expect(report.width).toBe(320);
    expect(report.height).toBe(240);
    expect(report.colorMode).toBe("Lossless (VP8L)");
  });

  it("reads WebP extended canvas dimensions and alpha flag", () => {
    const report = parseImageMetadata(makeWebpExtended(1000, 500, 0x10));
    expect(report.width).toBe(1000);
    expect(report.height).toBe(500);
    expect(report.colorMode).toBe("Extended (VP8X), alpha");
  });

  it("reads JPEG SOF dimensions, JFIF DPI and EXIF fields including GPS", () => {
    const report = parseImageMetadata(makeJpeg());
    expect(report.format).toBe("jpeg");
    expect(report.width).toBe(1200);
    expect(report.height).toBe(900);
    expect(report.bitDepth).toBe(8);
    expect(report.colorMode).toBe("YCbCr / RGB");
    expect(report.dpiX).toBe(300);
    expect(report.dpiY).toBe(300);
    expect(report.orientation).toBe(6);
    expect(report.hasExif).toBe(true);
    expect(report.cameraMake).toBe("SmokeCam");
    expect(report.cameraModel).toBe("Model X");
    expect(report.colorSpace).toBe("sRGB");
    expect(report.gps).toBeDefined();
    expect(report.gps!.latitude).toBeCloseTo(23 + 48 / 60 + 30 / 3600, 5);
    expect(report.gps!.longitude).toBeCloseTo(90.4, 5);
    const fields = Object.fromEntries(report.fields.map((field) => [field.label, field.value]));
    expect(fields["Lens"]).toBe("Smoke Lens");
    expect(fields["ISO"]).toBe("200");
    expect(fields["Exposure time"]).toBe("1/125 s");
    expect(fields["Aperture"]).toBe("f/2.8");
    expect(fields["Focal length"]).toBe("50 mm");
    expect(fields["Date taken"]).toBe("2026-01-02 03:04:05");
    expect(fields["GPS coordinates"]).toBe("23.808333, 90.400000");
  });

  it("rejects unsupported and truncated data with a friendly error", () => {
    expect(() => parseImageMetadata(asciiBytes("not an image at all"))).toThrow(/Only JPG, PNG and WebP/);
    expect(() => parseImageMetadata(asciiBytes("RIFF"))).toThrow(/not a JPG, PNG or WebP/);
    const brokenPng = concat(
      Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      pngChunk("IHDR", concat(be32(10), be32(10), Uint8Array.from([8, 2, 0, 0, 0]))).slice(0, 12),
    );
    expect(() => parseImageMetadata(brokenPng)).toThrow(/dimensions could not be read/);
  });

  it("formats helpers and aspect ratios", () => {
    expect(formatMetadataFormat("jpeg")).toBe("JPEG");
    expect(formatMetadataFormat("webp")).toBe("WebP");
    expect(megapixels(1600, 1200)).toBeCloseTo(1.92, 3);
    expect(aspectRatio(1600, 1200).ratio).toBe("4:3");
    expect(aspectRatio(1080, 1920).ratio).toBe("9:16");
    const print = printSizeAtDpi(3000, 2000, 300)!;
    expect(print.inchesW).toBeCloseTo(10, 5);
    expect(print.cmH).toBeCloseTo(16.933, 2);
    expect(printSizeAtDpi(100, 100, 0)).toBeNull();
    expect(orientationLabel(6)).toMatch(/90° clockwise/);
    expect(orientationLabel(null)).toBe("Not stored");
  });
});
