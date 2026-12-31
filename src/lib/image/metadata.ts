/**
 * Pure image metadata reader for JPEG, PNG and WebP.
 *
 * Runs on raw bytes only (no DOM APIs) so it can be unit-tested in Node and
 * reused anywhere. Anything malformed or unsupported inside an image is
 * skipped with a warning instead of throwing, so a damaged EXIF block never
 * stops the basic pixel dimensions from being shown.
 */
import { ToolError } from "../errors";

export type MetadataFormat = "jpeg" | "png" | "webp";

export interface MetadataField {
  label: string;
  value: string;
}

export interface GpsCoordinates {
  latitude: number;
  longitude: number;
}

export interface ImageMetadataReport {
  format: MetadataFormat;
  width: number;
  height: number;
  bitDepth: number | null;
  colorMode: string | null;
  dpiX: number | null;
  dpiY: number | null;
  /** EXIF orientation tag (1–8), when stored. */
  orientation: number | null;
  colorSpace: string | null;
  hasExif: boolean;
  cameraMake: string | null;
  cameraModel: string | null;
  fields: MetadataField[];
  gps: GpsCoordinates | null;
  warnings: string[];
}

const MAX_FIELD_LENGTH = 400;

function emptyReport(format: MetadataFormat): ImageMetadataReport {
  return {
    format,
    width: 0,
    height: 0,
    bitDepth: null,
    colorMode: null,
    dpiX: null,
    dpiY: null,
    orientation: null,
    colorSpace: null,
    hasExif: false,
    cameraMake: null,
    cameraModel: null,
    fields: [],
    gps: null,
    warnings: [],
  };
}

function cleanText(value: string): string {
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > MAX_FIELD_LENGTH ? `${cleaned.slice(0, MAX_FIELD_LENGTH)}…` : cleaned;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return "";
  const fixed = value.toFixed(decimals);
  return fixed.replace(/\.?0+$/, "");
}

function addField(fields: MetadataField[], label: string, raw: string | null | undefined): void {
  if (!raw) return;
  const value = cleanText(raw);
  if (!value) return;
  if (fields.some((field) => field.label === label)) return;
  fields.push({ label, value });
}

/* ─────────────────────────────── JPEG ─────────────────────────────── */

const SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function u16be(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 2 > bytes.length) return null;
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u32be(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 4 > bytes.length) return null;
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function u24le(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 3 > bytes.length) return null;
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function u32le(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 4 > bytes.length) return null;
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset < 0 || offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function decodeUtf8(bytes: Uint8Array, start: number, length: number): string {
  const slice = bytes.subarray(start, Math.min(bytes.length, start + length));
  try {
    return new TextDecoder("utf-8").decode(slice);
  } catch {
    let out = "";
    for (const byte of slice) out += String.fromCharCode(byte);
    return out;
  }
}

function readNullTerminated(bytes: Uint8Array, start: number, maxLength: number): string {
  let out = "";
  const end = Math.min(bytes.length, start + maxLength);
  for (let i = start; i < end; i += 1) {
    const byte = bytes[i];
    if (byte === 0) break;
    out += String.fromCharCode(byte);
  }
  return out;
}

function parseJpeg(bytes: Uint8Array, report: ImageMetadataReport): void {
  let offset = 2; // skip SOI (FF D8)
  let exifParsed = false;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    // Skip fill bytes (FF FF ...) before the marker.
    let markerIndex = offset + 1;
    while (markerIndex < bytes.length && bytes[markerIndex] === 0xff) markerIndex += 1;
    if (markerIndex >= bytes.length) break;
    const marker = bytes[markerIndex];
    offset = markerIndex + 1;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || marker === 0xda) break; // end of image / start of scan data
    const length = u16be(bytes, offset);
    if (length === null) break;
    if (length < 2) break;
    const dataStart = offset + 2;
    const dataLength = length - 2;
    if (dataStart + dataLength > bytes.length) {
      report.warnings.push("A JPEG section is truncated; some metadata may be missing.");
      break;
    }

    if (SOF_MARKERS.has(marker) && dataLength >= 6) {
      const precision = bytes[dataStart];
      const height = u16be(bytes, dataStart + 1) ?? 0;
      const width = u16be(bytes, dataStart + 3) ?? 0;
      const components = bytes[dataStart + 5];
      if (width > 0 && height > 0) {
        report.width = width;
        report.height = height;
        report.bitDepth = precision;
        report.colorMode =
          components === 1
            ? "Grayscale"
            : components === 3
              ? "YCbCr / RGB"
              : components === 4
                ? "CMYK / YCCK"
                : `${components} components`;
      }
    } else if (marker === 0xe0 && dataLength >= 12 && asciiAt(bytes, dataStart, "JFIF\0")) {
      const units = bytes[dataStart + 7];
      const xDensity = u16be(bytes, dataStart + 8) ?? 0;
      const yDensity = u16be(bytes, dataStart + 10) ?? 0;
      if (units === 1 && xDensity > 0 && yDensity > 0) {
        report.dpiX = report.dpiX ?? xDensity;
        report.dpiY = report.dpiY ?? yDensity;
      } else if (units === 2 && xDensity > 0 && yDensity > 0) {
        report.dpiX = report.dpiX ?? round2(xDensity * 2.54);
        report.dpiY = report.dpiY ?? round2(yDensity * 2.54);
      }
    } else if (marker === 0xe1 && !exifParsed && dataLength >= 14 && asciiAt(bytes, dataStart, "Exif\0\0")) {
      exifParsed = true;
      parseExifBlock(bytes, dataStart + 6, report);
    }

    offset = dataStart + dataLength;
  }
}

/* ─────────────────────────────── EXIF / TIFF ─────────────────────────────── */

const TIFF_TYPE_SIZES: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  6: 1, // SBYTE
  7: 1, // UNDEFINED
  8: 2, // SSHORT
  9: 4, // SLONG
  10: 8, // SRATIONAL
  11: 4, // FLOAT
  12: 8, // DOUBLE
};

interface TiffReader {
  bytes: Uint8Array;
  view: DataView;
  base: number;
  le: boolean;
}

interface ExifState {
  make?: string;
  model?: string;
  lens?: string;
  software?: string;
  dateTime?: string;
  dateOriginal?: string;
  dateDigitized?: string;
  artist?: string;
  copyright?: string;
  description?: string;
  orientation?: number;
  xResolution?: number;
  yResolution?: number;
  resolutionUnit?: number;
  exposureTime?: number;
  fNumber?: number;
  iso?: number;
  focalLength?: number;
  focalLength35?: number;
  colorSpaceRaw?: number;
  gpsLatRef?: string;
  gpsLat?: number[];
  gpsLonRef?: string;
  gpsLon?: number[];
  gpsAltitude?: number;
  gpsAltitudeRef?: number;
}

function tiffBounds(reader: TiffReader, offset: number, size: number): boolean {
  return offset >= 0 && size >= 0 && offset + size <= reader.bytes.length;
}

function readTiffU16(reader: TiffReader, offset: number): number | null {
  if (!tiffBounds(reader, offset, 2)) return null;
  return reader.view.getUint16(offset, reader.le);
}

function readTiffU32(reader: TiffReader, offset: number): number | null {
  if (!tiffBounds(reader, offset, 4)) return null;
  return reader.view.getUint32(offset, reader.le);
}

function readTiffInt32(reader: TiffReader, offset: number): number | null {
  if (!tiffBounds(reader, offset, 4)) return null;
  return reader.view.getInt32(offset, reader.le);
}

function readAsciiValue(reader: TiffReader, offset: number, count: number): string {
  if (!tiffBounds(reader, offset, count)) return "";
  let end = offset;
  const limit = offset + Math.min(count, 4096);
  while (end < limit && reader.bytes[end] !== 0) end += 1;
  return decodeUtf8(reader.bytes, offset, end - offset);
}

function readUnsignedValues(reader: TiffReader, offset: number, type: number, count: number): number[] {
  const values: number[] = [];
  const max = Math.min(count, 64);
  for (let i = 0; i < max; i += 1) {
    if (type === 1 || type === 7) {
      if (!tiffBounds(reader, offset + i, 1)) break;
      values.push(reader.bytes[offset + i]);
    } else if (type === 3) {
      const value = readTiffU16(reader, offset + i * 2);
      if (value === null) break;
      values.push(value);
    } else if (type === 4) {
      const value = readTiffU32(reader, offset + i * 4);
      if (value === null) break;
      values.push(value);
    } else if (type === 8) {
      const value = readTiffU16(reader, offset + i * 2);
      if (value === null) break;
      values.push(value);
    } else if (type === 9) {
      const value = readTiffInt32(reader, offset + i * 4);
      if (value === null) break;
      values.push(value);
    } else {
      break;
    }
  }
  return values;
}

function readRationals(reader: TiffReader, offset: number, type: number, count: number): number[] {
  const values: number[] = [];
  const signed = type === 10;
  const max = Math.min(count, 16);
  for (let i = 0; i < max; i += 1) {
    const at = offset + i * 8;
    if (!tiffBounds(reader, at, 8)) break;
    const numerator = signed ? reader.view.getInt32(at, reader.le) : reader.view.getUint32(at, reader.le);
    const denominator = signed ? reader.view.getInt32(at + 4, reader.le) : reader.view.getUint32(at + 4, reader.le);
    values.push(denominator === 0 ? 0 : numerator / denominator);
  }
  return values;
}

function parseExifIfd(
  reader: TiffReader,
  ifdRelativeOffset: number,
  kind: "ifd0" | "exif" | "gps",
  state: ExifState,
  report: ImageMetadataReport,
  depth: number,
): void {
  if (depth > 3) return;
  const ifdOffset = reader.base + ifdRelativeOffset;
  const count = readTiffU16(reader, ifdOffset);
  if (count === null || count === 0 || count > 512) return;

  for (let index = 0; index < count; index += 1) {
    const entry = ifdOffset + 2 + index * 12;
    if (!tiffBounds(reader, entry, 12)) break;
    const tag = readTiffU16(reader, entry);
    const type = readTiffU16(reader, entry + 2);
    const valueCount = readTiffU32(reader, entry + 4);
    if (tag === null || type === null || valueCount === null) break;
    const typeSize = TIFF_TYPE_SIZES[type];
    if (!typeSize || valueCount > 100_000) continue;
    const byteLength = typeSize * valueCount;
    let valueOffset: number;
    if (byteLength <= 4) {
      valueOffset = entry + 8;
    } else {
      const relative = readTiffU32(reader, entry + 8);
      if (relative === null) continue;
      valueOffset = reader.base + relative;
    }
    if (!tiffBounds(reader, valueOffset, byteLength)) continue;

    const text = (): string => (type === 2 ? readAsciiValue(reader, valueOffset, valueCount) : "");
    const firstUnsigned = (): number | null => {
      const values = readUnsignedValues(reader, valueOffset, type, 1);
      return values.length ? values[0] : null;
    };
    const firstRational = (): number | null => {
      if (type !== 5 && type !== 10) return null;
      const values = readRationals(reader, valueOffset, type, 1);
      return values.length ? values[0] : null;
    };

    if (kind === "ifd0") {
      switch (tag) {
        case 0x010e:
          state.description = state.description ?? text();
          break;
        case 0x010f:
          state.make = state.make ?? text();
          break;
        case 0x0110:
          state.model = state.model ?? text();
          break;
        case 0x0112:
          state.orientation = state.orientation ?? firstUnsigned() ?? undefined;
          break;
        case 0x011a:
          state.xResolution = state.xResolution ?? firstRational() ?? undefined;
          break;
        case 0x011b:
          state.yResolution = state.yResolution ?? firstRational() ?? undefined;
          break;
        case 0x0128:
          state.resolutionUnit = state.resolutionUnit ?? firstUnsigned() ?? undefined;
          break;
        case 0x0131:
          state.software = state.software ?? text();
          break;
        case 0x0132:
          state.dateTime = state.dateTime ?? text();
          break;
        case 0x013b:
          state.artist = state.artist ?? text();
          break;
        case 0x8298:
          state.copyright = state.copyright ?? text();
          break;
        case 0x8769: {
          const pointer = firstUnsigned();
          if (pointer !== null && pointer > 0) {
            parseExifIfd(reader, pointer, "exif", state, report, depth + 1);
          }
          break;
        }
        case 0x8825: {
          const pointer = firstUnsigned();
          if (pointer !== null && pointer > 0) {
            parseExifIfd(reader, pointer, "gps", state, report, depth + 1);
          }
          break;
        }
        default:
          break;
      }
    } else if (kind === "exif") {
      switch (tag) {
        case 0x829a:
          state.exposureTime = state.exposureTime ?? firstRational() ?? undefined;
          break;
        case 0x829d:
          state.fNumber = state.fNumber ?? firstRational() ?? undefined;
          break;
        case 0x8827:
          state.iso = state.iso ?? firstUnsigned() ?? undefined;
          break;
        case 0x9003:
          state.dateOriginal = state.dateOriginal ?? text();
          break;
        case 0x9004:
          state.dateDigitized = state.dateDigitized ?? text();
          break;
        case 0x920a:
          state.focalLength = state.focalLength ?? firstRational() ?? undefined;
          break;
        case 0xa001:
          state.colorSpaceRaw = state.colorSpaceRaw ?? firstUnsigned() ?? undefined;
          break;
        case 0xa405:
          state.focalLength35 = state.focalLength35 ?? firstUnsigned() ?? undefined;
          break;
        case 0xa433:
          state.lens = state.lens ?? text();
          break;
        case 0xa434: {
          const lensModel = text();
          if (state.lens && !state.lens.includes(lensModel)) state.lens = `${state.lens} ${lensModel}`.trim();
          else state.lens = state.lens ?? lensModel;
          break;
        }
        default:
          break;
      }
    } else {
      switch (tag) {
        case 0x0001:
          state.gpsLatRef = state.gpsLatRef ?? text().toUpperCase();
          break;
        case 0x0002:
          state.gpsLat =
            state.gpsLat ?? (type === 5 || type === 10 ? readRationals(reader, valueOffset, type, 3) : undefined);
          break;
        case 0x0003:
          state.gpsLonRef = state.gpsLonRef ?? text().toUpperCase();
          break;
        case 0x0004:
          state.gpsLon =
            state.gpsLon ?? (type === 5 || type === 10 ? readRationals(reader, valueOffset, type, 3) : undefined);
          break;
        case 0x0005:
          state.gpsAltitudeRef = state.gpsAltitudeRef ?? firstUnsigned() ?? undefined;
          break;
        case 0x0006:
          state.gpsAltitude = state.gpsAltitude ?? firstRational() ?? undefined;
          break;
        default:
          break;
      }
    }
  }
}

function formatExifDate(value: string): string {
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(value.trim());
  if (!match) return value.trim();
  return `${match[1]}-${match[2]}-${match[3]} ${match[4]}:${match[5]}:${match[6]}`;
}

function toDms(values: number[]): number | null {
  if (values.length < 3) return null;
  const [degrees, minutes, seconds] = values;
  if (![degrees, minutes, seconds].every(Number.isFinite)) return null;
  return degrees + minutes / 60 + seconds / 3600;
}

function applyExifState(bytes: Uint8Array, tiffStart: number, report: ImageMetadataReport): void {
  if (tiffStart < 0 || tiffStart + 8 > bytes.length) {
    report.warnings.push("The embedded EXIF data is truncated.");
    return;
  }
  const order = String.fromCharCode(bytes[tiffStart], bytes[tiffStart + 1]);
  if (order !== "II" && order !== "MM") {
    report.warnings.push("The embedded EXIF data could not be read.");
    return;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const reader: TiffReader = { bytes, view, base: tiffStart, le: order === "II" };
  const magic = readTiffU16(reader, tiffStart + 2);
  const firstIfd = readTiffU32(reader, tiffStart + 4);
  if (magic !== 42 || firstIfd === null || firstIfd < 8) {
    report.warnings.push("The embedded EXIF data has an unexpected format.");
    return;
  }

  const state: ExifState = {};
  parseExifIfd(reader, firstIfd, "ifd0", state, report, 0);
  report.hasExif = true;

  const make = state.make ? cleanText(state.make) : "";
  const model = state.model ? cleanText(state.model) : "";
  if (make) report.cameraMake = make;
  if (model) report.cameraModel = model;
  if (state.orientation && state.orientation >= 1 && state.orientation <= 8) {
    report.orientation = state.orientation;
  }
  if (report.dpiX === null && state.xResolution && state.xResolution > 0) {
    let x = state.xResolution;
    let y = state.yResolution && state.yResolution > 0 ? state.yResolution : x;
    if (state.resolutionUnit === 3) {
      x *= 2.54;
      y *= 2.54;
    }
    if (state.resolutionUnit === 2 || state.resolutionUnit === 3) {
      report.dpiX = round2(x);
      report.dpiY = round2(y);
    }
  }
  if (state.colorSpaceRaw === 1) report.colorSpace = "sRGB";
  else if (state.colorSpaceRaw === 65535) report.colorSpace = "Uncalibrated";
  else if (state.colorSpaceRaw === 2) report.colorSpace = "Adobe RGB";

  addField(report.fields, "Camera make", make);
  addField(report.fields, "Camera model", model);
  addField(report.fields, "Lens", state.lens);
  addField(report.fields, "Date taken", state.dateOriginal ? formatExifDate(state.dateOriginal) : null);
  addField(report.fields, "Date digitised", state.dateDigitized ? formatExifDate(state.dateDigitized) : null);
  addField(report.fields, "Date modified", state.dateTime ? formatExifDate(state.dateTime) : null);
  addField(report.fields, "Software", state.software);
  if (state.exposureTime && state.exposureTime > 0) {
    const exposure =
      state.exposureTime < 1
        ? `1/${Math.max(1, Math.round(1 / state.exposureTime))} s`
        : `${formatNumber(state.exposureTime, 2)} s`;
    addField(report.fields, "Exposure time", exposure);
  }
  if (state.fNumber && state.fNumber > 0) addField(report.fields, "Aperture", `f/${formatNumber(state.fNumber, 1)}`);
  if (state.iso && state.iso > 0) addField(report.fields, "ISO", String(state.iso));
  if (state.focalLength && state.focalLength > 0) {
    addField(report.fields, "Focal length", `${formatNumber(state.focalLength, 1)} mm`);
  }
  if (state.focalLength35 && state.focalLength35 > 0) {
    addField(report.fields, "35 mm equivalent", `${state.focalLength35} mm`);
  }
  if (report.colorSpace) addField(report.fields, "Colour space (EXIF)", report.colorSpace);
  addField(report.fields, "Artist", state.artist);
  addField(report.fields, "Copyright", state.copyright);
  addField(report.fields, "Description", state.description);

  const latitude = state.gpsLat ? toDms(state.gpsLat) : null;
  const longitude = state.gpsLon ? toDms(state.gpsLon) : null;
  if (latitude !== null && longitude !== null) {
    const signedLat = state.gpsLatRef === "S" ? -latitude : latitude;
    const signedLon = state.gpsLonRef === "W" ? -longitude : longitude;
    report.gps = {
      latitude: Math.round(signedLat * 1e6) / 1e6,
      longitude: Math.round(signedLon * 1e6) / 1e6,
    };
    addField(report.fields, "GPS coordinates", `${report.gps.latitude.toFixed(6)}, ${report.gps.longitude.toFixed(6)}`);
  }
  if (state.gpsAltitude !== undefined) {
    const altitude = state.gpsAltitudeRef === 1 ? -state.gpsAltitude : state.gpsAltitude;
    addField(report.fields, "GPS altitude", `${formatNumber(altitude, 1)} m`);
  }
}

function parseExifBlock(bytes: Uint8Array, tiffStart: number, report: ImageMetadataReport): void {
  try {
    applyExifState(bytes, tiffStart, report);
  } catch {
    report.warnings.push("The embedded EXIF metadata could not be read and was skipped.");
  }
}

/* ─────────────────────────────── PNG ─────────────────────────────── */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && PNG_SIGNATURE.every((value, index) => bytes[index] === value);
}

const PNG_TEXT_LABELS: Record<string, string> = {
  Title: "Title",
  Author: "Author",
  Description: "Description",
  Copyright: "Copyright",
  Software: "Software",
  "Creation Time": "Created",
  Comment: "Comment",
  Disclaimer: "Disclaimer",
  Source: "Source",
  Warning: "Warning",
};

function parsePng(bytes: Uint8Array, report: ImageMetadataReport): void {
  let offset = 8;
  let sawHeader = false;
  while (offset + 12 <= bytes.length) {
    const length = u32be(bytes, offset);
    if (length === null) break;
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const dataStart = offset + 8;
    if (length > bytes.length || dataStart + length + 4 > bytes.length) {
      report.warnings.push("A PNG chunk is truncated; some metadata may be missing.");
      break;
    }
    if (type === "IHDR" && length >= 13) {
      report.width = u32be(bytes, dataStart) ?? 0;
      report.height = u32be(bytes, dataStart + 4) ?? 0;
      report.bitDepth = bytes[dataStart + 8];
      const colorType = bytes[dataStart + 9];
      const colorNames: Record<number, string> = {
        0: "Grayscale",
        2: "RGB",
        3: "Indexed colour",
        4: "Grayscale + alpha",
        6: "RGBA",
      };
      report.colorMode = colorNames[colorType] ?? `Colour type ${colorType}`;
      report.colorSpace = colorType === 3 ? "Palette" : null;
      sawHeader = true;
    } else if (type === "pHYs" && length >= 9) {
      const ppuX = u32be(bytes, dataStart) ?? 0;
      const ppuY = u32be(bytes, dataStart + 4) ?? 0;
      const unit = bytes[dataStart + 8];
      if (unit === 1 && ppuX > 0 && ppuY > 0) {
        report.dpiX = report.dpiX ?? round2(ppuX * 0.0254);
        report.dpiY = report.dpiY ?? round2(ppuY * 0.0254);
      }
    } else if (type === "tEXt" && length > 1) {
      let separator = -1;
      const limit = Math.min(dataStart + length, dataStart + 80);
      for (let i = dataStart; i < limit; i += 1) {
        if (bytes[i] === 0) {
          separator = i;
          break;
        }
      }
      if (separator > dataStart) {
        const keyword = decodeUtf8(bytes, dataStart, separator - dataStart);
        const value = decodeUtf8(bytes, separator + 1, dataStart + length - separator - 1);
        addField(report.fields, PNG_TEXT_LABELS[keyword] ?? `Text: ${keyword}`, value);
      }
    } else if (type === "iTXt" && length > 4) {
      let separator = -1;
      const limit = Math.min(dataStart + length, dataStart + 80);
      for (let i = dataStart; i < limit; i += 1) {
        if (bytes[i] === 0) {
          separator = i;
          break;
        }
      }
      if (separator > dataStart) {
        const keyword = decodeUtf8(bytes, dataStart, separator - dataStart);
        const compressionFlag = bytes[separator + 1];
        if (compressionFlag === 0) {
          // keyword\0 flag method language\0 translated\0 text
          let position = separator + 3;
          while (position < dataStart + length && bytes[position] !== 0) position += 1;
          position += 1;
          while (position < dataStart + length && bytes[position] !== 0) position += 1;
          position += 1;
          if (position <= dataStart + length) {
            const value = decodeUtf8(bytes, position, dataStart + length - position);
            addField(report.fields, PNG_TEXT_LABELS[keyword] ?? `Text: ${keyword}`, value);
          }
        }
      }
    } else if (type === "eXIf" && length >= 8) {
      let tiffStart = dataStart;
      if (asciiAt(bytes, dataStart, "Exif\0\0")) tiffStart += 6;
      parseExifBlock(bytes, tiffStart, report);
    } else if (type === "IEND") {
      break;
    }
    offset = dataStart + length + 4;
  }
  if (!sawHeader || report.width <= 0 || report.height <= 0) {
    report.width = 0;
    report.height = 0;
  }
}

/* ─────────────────────────────── WebP ─────────────────────────────── */

function isWebp(bytes: Uint8Array): boolean {
  return bytes.length >= 12 && asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WEBP");
}

function parseWebp(bytes: Uint8Array, report: ImageMetadataReport): void {
  let offset = 12;
  let sawExtended = false;
  let sawImage = false;
  while (offset + 8 <= bytes.length) {
    const type = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    const size = u32le(bytes, offset + 4);
    if (size === null) break;
    const dataStart = offset + 8;
    if (dataStart + size > bytes.length) {
      report.warnings.push("A WebP chunk is truncated; some metadata may be missing.");
      break;
    }
    if (type === "VP8X" && size >= 10) {
      const flags = bytes[dataStart];
      const width = u24le(bytes, dataStart + 4);
      const height = u24le(bytes, dataStart + 7);
      if (width !== null && height !== null) {
        report.width = width + 1;
        report.height = height + 1;
      }
      const traits: string[] = ["Extended (VP8X)"];
      if (flags & 0x10) traits.push("alpha");
      if (flags & 0x02) traits.push("animation");
      report.colorMode = traits.join(", ");
      if (flags & 0x20) addField(report.fields, "ICC colour profile", "Embedded");
      sawExtended = true;
    } else if (type === "VP8 " && size >= 10) {
      sawImage = true;
      if (bytes[dataStart + 3] === 0x9d && bytes[dataStart + 4] === 0x01 && bytes[dataStart + 5] === 0x2a) {
        const width = (bytes[dataStart + 6] | (bytes[dataStart + 7] << 8)) & 0x3fff;
        const height = (bytes[dataStart + 8] | (bytes[dataStart + 9] << 8)) & 0x3fff;
        if (!sawExtended) {
          report.width = width;
          report.height = height;
          report.colorMode = "Lossy (VP8)";
        }
      }
    } else if (type === "VP8L" && size >= 5) {
      sawImage = true;
      if (bytes[dataStart] === 0x2f) {
        const bits = u32le(bytes, dataStart + 1);
        if (bits !== null && !sawExtended) {
          report.width = (bits & 0x3fff) + 1;
          report.height = ((bits >>> 14) & 0x3fff) + 1;
          report.colorMode = "Lossless (VP8L)";
        }
      }
    } else if (type === "EXIF" && size >= 8) {
      let tiffStart = dataStart;
      if (asciiAt(bytes, dataStart, "Exif\0\0")) tiffStart += 6;
      parseExifBlock(bytes, tiffStart, report);
    }
    offset = dataStart + size + (size & 1);
  }
  if (!sawImage && !sawExtended) {
    report.width = 0;
    report.height = 0;
  }
}

/* ─────────────────────────────── Public API ─────────────────────────────── */

/** Parse pixel dimensions, embedded print resolution and common EXIF/text metadata. */
export function parseImageMetadata(bytes: Uint8Array): ImageMetadataReport {
  if (!bytes || bytes.length < 12) {
    throw new ToolError("unsupported-type", "This file is not a JPG, PNG or WebP image that can be inspected.");
  }
  let report: ImageMetadataReport;
  if (isPng(bytes)) {
    report = emptyReport("png");
    parsePng(bytes, report);
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    report = emptyReport("jpeg");
    parseJpeg(bytes, report);
  } else if (isWebp(bytes)) {
    report = emptyReport("webp");
    parseWebp(bytes, report);
  } else {
    throw new ToolError("unsupported-type", "Only JPG, PNG and WebP images can be inspected.");
  }
  if (report.width <= 0 || report.height <= 0) {
    throw new ToolError(
      "decode-failed",
      "The image dimensions could not be read from this file. It may be damaged or use an unsupported variant.",
    );
  }
  return report;
}

/** Update a report's stored orientation from a browser-decoded image when EXIF was absent. */
export function formatMetadataFormat(format: MetadataFormat): string {
  return format === "jpeg" ? "JPEG" : format === "png" ? "PNG" : "WebP";
}

export function megapixels(width: number, height: number): number {
  return (width * height) / 1_000_000;
}

export function aspectRatio(width: number, height: number): { ratio: string; decimal: number } {
  if (width <= 0 || height <= 0) return { ratio: "—", decimal: 0 };
  let a = Math.round(width);
  let b = Math.round(height);
  const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y));
  const divisor = gcd(a, b) || 1;
  a /= divisor;
  b /= divisor;
  const decimal = width / height;
  // Very large co-prime pairs are not meaningful to people; show a rounded ratio instead.
  const ratio = a <= 64 && b <= 64 ? `${a}:${b}` : `${decimal.toFixed(2)}:1`;
  return { ratio, decimal };
}

export function printSizeAtDpi(width: number, height: number, dpi: number): { inchesW: number; inchesH: number; cmW: number; cmH: number } | null {
  if (!Number.isFinite(dpi) || dpi <= 0 || width <= 0 || height <= 0) return null;
  const inchesW = width / dpi;
  const inchesH = height / dpi;
  return { inchesW, inchesH, cmW: inchesW * 2.54, cmH: inchesH * 2.54 };
}

const ORIENTATION_LABELS: Record<number, string> = {
  1: "Normal (no rotation)",
  2: "Mirrored horizontally",
  3: "Rotated 180°",
  4: "Mirrored vertically",
  5: "Mirrored and rotated 90° counter-clockwise",
  6: "Rotated 90° clockwise",
  7: "Mirrored and rotated 90° clockwise",
  8: "Rotated 90° counter-clockwise",
};

export function orientationLabel(orientation: number | null): string {
  if (!orientation) return "Not stored";
  return ORIENTATION_LABELS[orientation] ?? `Value ${orientation}`;
}
