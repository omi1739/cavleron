import { describe, expect, it } from "vitest";
import JsBarcode from "jsbarcode";
import { BARCODE_FORMATS, barcodeFormatInfo, gtinCheckDigit, jsbarcodeFormat, validateBarcodeValue } from "./barcode";

describe("gtinCheckDigit", () => {
  it("computes EAN-13, EAN-8, UPC-A and ITF-14 check digits", () => {
    expect(gtinCheckDigit("123456789012", 1)).toBe(8);
    expect(gtinCheckDigit("1234567", 3)).toBe(0);
    expect(gtinCheckDigit("12345678901", 3)).toBe(2);
    expect(gtinCheckDigit("1234567890123", 3)).toBe(1);
  });
});

describe("validateBarcodeValue", () => {
  it("adds the check digit for 12-digit EAN-13 values and accepts a correct 13-digit value", () => {
    expect(validateBarcodeValue("EAN13", "123456789012")).toEqual({ ok: true, value: "1234567890128" });
    expect(validateBarcodeValue("EAN13", "1234567890128")).toEqual({ ok: true, value: "1234567890128" });
  });

  it("reports a wrong check digit with the expected one", () => {
    const result = validateBarcodeValue("EAN13", "1234567890123");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/should be 8, not 3/);
  });

  it("validates EAN-8, UPC-A and ITF-14 lengths", () => {
    expect(validateBarcodeValue("EAN8", "1234567")).toEqual({ ok: true, value: "12345670" });
    expect(validateBarcodeValue("EAN8", "123456")).toMatchObject({ ok: false });
    expect(validateBarcodeValue("UPCA", "12345678901")).toEqual({ ok: true, value: "123456789012" });
    expect(validateBarcodeValue("ITF14", "1234567890123")).toEqual({ ok: true, value: "12345678901231" });
    expect(validateBarcodeValue("EAN13", "12345abc9012")).toMatchObject({ ok: false, error: /digits only/ });
  });

  it("uppercases Code 39 and rejects unsupported characters", () => {
    expect(validateBarcodeValue("CODE39", "student-2026")).toEqual({ ok: true, value: "STUDENT-2026" });
    const bad = validateBarcodeValue("CODE39", "hello_world");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/Code 39 only supports/);
  });

  it("accepts ASCII for Code 128 and rejects Bangla/Unicode with a QR hint", () => {
    expect(validateBarcodeValue("CODE128", "STK-2026 / A")).toEqual({ ok: true, value: "STK-2026 / A" });
    const bad = validateBarcodeValue("CODE128", "বাংলা");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatch(/QR Code Generator/);
    expect(validateBarcodeValue("CODE128", "   ")).toMatchObject({ ok: false });
  });

  it("exposes format metadata with unique ids", () => {
    const ids = BARCODE_FORMATS.map((format) => format.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(["CODE128", "CODE39", "EAN13", "EAN8", "UPCA", "ITF14"]);
    expect(barcodeFormatInfo("EAN8").label).toBe("EAN-8");
  });
});

describe("jsbarcodeFormat", () => {
  it("maps every offered format onto an encoder JsBarcode actually registers", () => {
    // Regression: JsBarcode has no `UPCA` module (it is called `UPC`), so the
    // UPC-A option threw "UPCA is not a function" and never rendered.
    // `getModule` exists at runtime but is missing from the published types.
    const getModule = (JsBarcode as unknown as { getModule: (name: string) => unknown }).getModule;
    expect(jsbarcodeFormat("UPCA")).toBe("UPC");
    for (const format of BARCODE_FORMATS) {
      const encoder = jsbarcodeFormat(format.id);
      expect(typeof getModule.call(JsBarcode, encoder), `${format.id} → ${encoder}`).toBe("function");
    }
  });

  it("keeps validated UPC-A values in the shape JsBarcode's UPC encoder accepts", () => {
    // UPC accepts 11 digits (check digit added) or 12 with a valid check digit —
    // our validator always hands over exactly 12 verified digits.
    const validated = validateBarcodeValue("UPCA", "12345678901");
    expect(validated).toEqual({ ok: true, value: "123456789012" });
    expect(validated.ok && /^[0-9]{12}$/.test(validated.value)).toBe(true);
  });
});
