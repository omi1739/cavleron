import { describe, expect, it } from "vitest";
import { buildZip, crc32, safeZipName } from "./zip";

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Read the central directory back out of a ZIP to check its structure. */
function listZip(bytes: Uint8Array): Array<{ name: string; size: number; crc: number; data: string }> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("no end-of-central-directory record");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries: Array<{ name: string; size: number; crc: number; data: string }> = [];
  for (let i = 0; i < count; i += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("bad central header");
    const crc = view.getUint32(offset + 16, true);
    const size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = dec.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const data = dec.decode(bytes.subarray(dataStart, dataStart + size));
    entries.push({ name, size, crc, data });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

describe("crc32", () => {
  it("matches known test vectors", () => {
    expect(crc32(enc.encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
    expect(crc32(enc.encode("hello"))).toBe(0x3610a686);
  });
});

describe("buildZip", () => {
  it("stores several files with correct names, sizes, CRCs and data", () => {
    const files = [
      { name: "page-1.pdf", data: enc.encode("%PDF-1.7 first") },
      { name: "page-2.pdf", data: new Uint8Array([0, 1, 2, 250, 251, 252]) },
      { name: "notes.txt", data: enc.encode("hello world") },
    ];
    const zip = buildZip(files, new Date(2026, 0, 2, 3, 4, 6));
    expect(zip.length).toBeGreaterThan(22);
    const listed = listZip(zip);
    expect(listed.map((entry) => entry.name)).toEqual(["page-1.pdf", "page-2.pdf", "notes.txt"]);
    expect(listed[0].data).toBe("%PDF-1.7 first");
    expect(listed[1].size).toBe(6);
    expect(listed[2].data).toBe("hello world");
    expect(listed[2].crc).toBe(crc32(enc.encode("hello world")));
    // Every local header starts with its signature.
    const view = new DataView(zip.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    // EOCD sits at the very end with no archive comment.
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(zip.length - 22 + 20, true)).toBe(0);
  });

  it("rejects an empty archive", () => {
    expect(() => buildZip([])).toThrow(/at least one file/i);
  });
});

describe("safeZipName", () => {
  it("strips folders, control characters and unsafe symbols", () => {
    expect(safeZipName("../../etc/passwd")).toBe("_.._etc_passwd");
    expect(safeZipName("a/b\\c.pdf")).toBe("a_b_c.pdf");
    expect(safeZipName('report:final?"<>|.pdf')).toBe("report_final_____.pdf");
    expect(safeZipName("   ")).toBe("file");
    expect(safeZipName("...", "fallback")).toBe("fallback");
  });
});
