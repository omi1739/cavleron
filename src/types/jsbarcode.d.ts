/**
 * Minimal type declaration for `jsbarcode` (the package ships jsbarcode.d.ts
 * at its root without a `types` field, which moduleResolution: "bundler"
 * cannot find automatically).
 */
declare module "jsbarcode" {
  export interface JsBarcodeOptions {
    format?: string;
    width?: number;
    height?: number;
    displayValue?: boolean;
    text?: string;
    fontOptions?: string;
    font?: string;
    textAlign?: string;
    textPosition?: string;
    textMargin?: number;
    fontSize?: number;
    background?: string;
    lineColor?: string;
    margin?: number;
    marginTop?: number;
    marginBottom?: number;
    marginLeft?: number;
    marginRight?: number;
    valid?: (valid: boolean) => void;
    flat?: boolean;
  }
  export default function JsBarcode(
    element: unknown,
    data: string,
    options?: JsBarcodeOptions,
  ): void;
}
