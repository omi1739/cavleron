/**
 * Barcode format rules for the Barcode Generator (rendered with JsBarcode).
 *
 * The helpers validate and normalise values first so users get plain-language
 * messages (and check digits can be added automatically) instead of a generic
 * renderer error. Pure functions — unit-tested without a DOM.
 */

export type BarcodeFormat = "CODE128" | "CODE39" | "EAN13" | "EAN8" | "UPCA" | "ITF14";

export interface BarcodeFormatInfo {
  id: BarcodeFormat;
  label: string;
  hint: string;
  /** Placeholder shown in the value input. */
  placeholder: string;
  maxLength: number;
}

export const BARCODE_FORMATS: BarcodeFormatInfo[] = [
  {
    id: "CODE128",
    label: "Code 128",
    hint: "English letters, digits and standard ASCII symbols. Best general-purpose format for labels and IDs.",
    placeholder: "STK-2026-001",
    maxLength: 80,
  },
  {
    id: "CODE39",
    label: "Code 39",
    hint: "Uppercase A–Z, digits 0–9 and - . space $ / + %. Lowercase letters are converted to uppercase.",
    placeholder: "STUDENT-2026",
    maxLength: 60,
  },
  {
    id: "EAN13",
    label: "EAN-13",
    hint: "Retail product barcode. Enter 12 digits and the check digit is calculated, or all 13 digits.",
    placeholder: "123456789012",
    maxLength: 13,
  },
  {
    id: "EAN8",
    label: "EAN-8",
    hint: "Small retail barcode. Enter 7 digits and the check digit is calculated, or all 8 digits.",
    placeholder: "1234567",
    maxLength: 8,
  },
  {
    id: "UPCA",
    label: "UPC-A",
    hint: "North American retail barcode. Enter 11 digits and the check digit is calculated, or all 12 digits.",
    placeholder: "12345678901",
    maxLength: 12,
  },
  {
    id: "ITF14",
    label: "ITF-14",
    hint: "Shipping-carton barcode. Enter 13 digits and the check digit is calculated, or all 14 digits.",
    placeholder: "1234567890123",
    maxLength: 14,
  },
];

export function barcodeFormatInfo(format: BarcodeFormat): BarcodeFormatInfo {
  return BARCODE_FORMATS.find((item) => item.id === format) ?? BARCODE_FORMATS[0];
}

/**
 * The encoder name JsBarcode actually registers for a format.
 *
 * JsBarcode ships a `UPC` module (UPC-A) but no `UPCA` one, so passing our id
 * straight through throws "UPCA is not a function" and the preview never
 * renders. Everything else maps to itself.
 */
export function jsbarcodeFormat(format: BarcodeFormat): string {
  return format === "UPCA" ? "UPC" : format;
}

export type BarcodeValidation = { ok: true; value: string } | { ok: false; error: string };

/** GS1 modulo-10 check digit. `leftWeight` is the weight (1 or 3) of the first digit. */
export function gtinCheckDigit(digits: string, leftWeight: 1 | 3): number {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    const digit = digits.charCodeAt(index) - 48;
    const weight = index % 2 === 0 ? leftWeight : leftWeight === 1 ? 3 : 1;
    sum += digit * weight;
  }
  return (10 - (sum % 10)) % 10;
}

function validateGtin(raw: string, label: string, dataDigits: number, leftWeight: 1 | 3): BarcodeValidation {
  const value = raw.trim();
  if (!/^\d+$/.test(value)) return { ok: false, error: `${label} accepts digits only.` };
  if (value.length !== dataDigits && value.length !== dataDigits + 1) {
    return {
      ok: false,
      error: `${label} needs ${dataDigits} digits (or ${dataDigits + 1} including the check digit).`,
    };
  }
  const data = value.slice(0, dataDigits);
  const expected = gtinCheckDigit(data, leftWeight);
  if (value.length === dataDigits) return { ok: true, value: `${data}${expected}` };
  const given = value.charCodeAt(dataDigits) - 48;
  if (given !== expected) {
    return {
      ok: false,
      error: `The check digit for ${data} should be ${expected}, not ${given}. Enter ${dataDigits} digits to calculate it automatically.`,
    };
  }
  return { ok: true, value };
}

/** Validate the value and return the exact digits/text that will be encoded. */
export function validateBarcodeValue(format: BarcodeFormat, raw: string): BarcodeValidation {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "Enter a value to encode." };

  switch (format) {
    case "EAN13":
      return validateGtin(trimmed, "EAN-13", 12, 1);
    case "EAN8":
      return validateGtin(trimmed, "EAN-8", 7, 3);
    case "UPCA":
      return validateGtin(trimmed, "UPC-A", 11, 3);
    case "ITF14":
      return validateGtin(trimmed, "ITF-14", 13, 3);
    case "CODE39": {
      const value = trimmed.toUpperCase();
      if (value.length > 60) return { ok: false, error: "Code 39 supports up to 60 characters. Shorten the value." };
      if (!/^[0-9A-Z\-. $/+%]+$/.test(value)) {
        return {
          ok: false,
          error: "Code 39 only supports A–Z, 0–9 and the symbols - . space $ / + %. Use Code 128 for other characters.",
        };
      }
      return { ok: true, value };
    }
    case "CODE128":
    default: {
      if (trimmed.length > 80) return { ok: false, error: "Code 128 supports up to 80 characters. Shorten the value." };
      for (const character of trimmed) {
        const code = character.codePointAt(0) ?? 0;
        if (code < 0x20 || code > 0x7e) {
          return {
            ok: false,
            error:
              "Code 128 supports English letters, digits and standard ASCII symbols only. For Bangla or other Unicode text, use the QR Code Generator.",
          };
        }
      }
      return { ok: true, value: trimmed };
    }
  }
}
