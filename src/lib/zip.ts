/**
 * Minimal ZIP writer (STORE method, no compression).
 *
 * Used to bundle several PDFs or images into one download without pulling in a
 * compression library. Files are already-compressed PDF/JPEG/PNG data, so
 * storing them uncompressed costs almost nothing and the archive opens in every
 * standard unzip tool on Windows, macOS, Android and iOS.
 */

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/** Make an entry name safe inside an archive (no folders, no parent paths). */
export function safeZipName(name: string, fallback = "file"): string {
  const cleaned = name
    .replace(/[\\/]+/g, "_")
    .replace(/[\u0000-\u001f<>:"|?*]/g, "_")
    .replace(/^\.+/, "")
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 120) : fallback;
}

const UTF8_FLAG = 0x0800;
const encoder = new TextEncoder();

/** Build a ZIP archive. Returns the raw bytes (useful for tests) — see createZipBlob for downloads. */
export function buildZip(entries: ZipEntry[], now: Date = new Date()): Uint8Array {
  if (entries.length === 0) throw new Error("Add at least one file before creating a ZIP archive.");
  if (entries.length > 0xffff) throw new Error("A ZIP archive can hold at most 65,535 files.");

  const { time, date } = dosDateTime(now);
  const prepared = entries.map((entry, index) => {
    const nameBytes = encoder.encode(safeZipName(entry.name, `file-${index + 1}`));
    return { nameBytes, data: entry.data, crc: crc32(entry.data) };
  });

  let localSize = 0;
  let centralSize = 0;
  for (const item of prepared) {
    localSize += 30 + item.nameBytes.length + item.data.length;
    centralSize += 46 + item.nameBytes.length;
  }
  const total = localSize + centralSize + 22;
  if (total > 0xffffffff) throw new Error("This archive would be larger than 4 GB and cannot be created in the browser.");

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let offset = 0;

  const writeU16 = (value: number) => {
    view.setUint16(offset, value, true);
    offset += 2;
  };
  const writeU32 = (value: number) => {
    view.setUint32(offset, value >>> 0, true);
    offset += 4;
  };

  const localOffsets: number[] = [];
  for (const item of prepared) {
    localOffsets.push(offset);
    writeU32(0x04034b50);
    writeU16(20); // version needed
    writeU16(UTF8_FLAG);
    writeU16(0); // stored
    writeU16(time);
    writeU16(date);
    writeU32(item.crc);
    writeU32(item.data.length);
    writeU32(item.data.length);
    writeU16(item.nameBytes.length);
    writeU16(0);
    out.set(item.nameBytes, offset);
    offset += item.nameBytes.length;
    out.set(item.data, offset);
    offset += item.data.length;
  }

  const centralStart = offset;
  prepared.forEach((item, index) => {
    writeU32(0x02014b50);
    writeU16(20); // version made by
    writeU16(20); // version needed
    writeU16(UTF8_FLAG);
    writeU16(0);
    writeU16(time);
    writeU16(date);
    writeU32(item.crc);
    writeU32(item.data.length);
    writeU32(item.data.length);
    writeU16(item.nameBytes.length);
    writeU16(0); // extra
    writeU16(0); // comment
    writeU16(0); // disk number
    writeU16(0); // internal attrs
    writeU32(0); // external attrs
    writeU32(localOffsets[index]);
    out.set(item.nameBytes, offset);
    offset += item.nameBytes.length;
  });

  writeU32(0x06054b50);
  writeU16(0);
  writeU16(0);
  writeU16(prepared.length);
  writeU16(prepared.length);
  writeU32(offset - centralStart);
  writeU32(centralStart);
  writeU16(0);

  return out;
}

export function createZipBlob(entries: Array<{ name: string; blob: Blob }>): Promise<Blob> {
  return (async () => {
    const withData: ZipEntry[] = [];
    for (const entry of entries) {
      withData.push({ name: entry.name, data: new Uint8Array(await entry.blob.arrayBuffer()) });
    }
    const bytes = buildZip(withData);
    // Copy into a fresh ArrayBuffer so the Blob owns plain bytes (TypeScript-safe).
    return new Blob([bytes.buffer as ArrayBuffer], { type: "application/zip" });
  })();
}
