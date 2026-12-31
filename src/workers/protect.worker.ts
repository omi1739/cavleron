/// <reference lib="webworker" />
/**
 * PDF protection worker.
 *
 * Uses `pdf-lib-plus-encrypt` (MIT) to write 256-bit AES (revision 5) encryption into a PDF.
 * It only encrypts — opening an existing encrypted PDF with a password is
 * handled in the PDF Protect tool via PDF.js, so this worker is loaded lazily
 * only when the user presses "Protect PDF".
 */
import { PDFDocument } from "pdf-lib-plus-encrypt";
import type { ProtectPdfPayload, ProtectWorkerRequest, ProtectWorkerResponse } from "../lib/pdf/protect";

const scope = self as unknown as DedicatedWorkerGlobalScope;

function report(id: number, value: number, label?: string): void {
  const message: ProtectWorkerResponse = { id, type: "progress", value, label };
  scope.postMessage(message);
}

function toTransferable(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function handle(id: number, payload: ProtectPdfPayload): Promise<void> {
  try {
    report(id, 8, "Opening PDF…");
    let pdf: PDFDocument;
    try {
      pdf = await PDFDocument.load(payload.bytes, { updateMetadata: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/encrypt|password/i.test(message)) {
        throw new Error(
          "This PDF is already password-protected or encrypted. Use “Remove password” with the original password first if you are authorised to unlock it.",
        );
      }
      throw new Error("This PDF could not be read. It may be damaged.");
    }
    if (pdf.isEncrypted) {
      throw new Error(
        "This PDF is already password-protected or encrypted. Use “Remove password” with the original password first if you are authorised to unlock it.",
      );
    }
    const pageCount = pdf.getPageCount();
    if (pageCount === 0) throw new Error("This PDF has no pages.");
    if (pageCount > 1500) throw new Error("This PDF has more than 1,500 pages, which is over this tool's safety limit.");

    const permissions = payload.permissions;
    report(id, 35, "Encrypting with AES…");
    // pdf-lib-plus-encrypt 1.1.0 ignores a `pdfVersion` option passed to encrypt():
    // it overwrites it with the document header version ("1.7"), which selects the
    // revision-4 handler (128-bit AES / AESV2). The security setup only upgrades to
    // revision 5 (256-bit AES / AESV3) when it sees "1.7ext3", so report that version
    // from the header during encryption. The header itself still serialises as
    // "%PDF-1.7" because it is written from its stored major/minor fields.
    const context = (pdf as unknown as { context: { header: { getVersion: () => string } } }).context;
    const header = context.header;
    const originalGetVersion = header.getVersion.bind(header);
    header.getVersion = () => "1.7ext3";
    try {
      await pdf.encrypt({
        userPassword: payload.userPassword,
        ownerPassword: payload.ownerPassword && payload.ownerPassword.length > 0 ? payload.ownerPassword : payload.userPassword,
        permissions: {
          printing: permissions.printing,
          copying: permissions.copying,
          modifying: permissions.modifying,
          annotating: permissions.annotating,
          fillingForms: permissions.annotating,
          contentAccessibility: permissions.copying,
          documentAssembly: permissions.modifying,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      throw new Error(message || "The PDF could not be encrypted. Try a shorter password.");
    } finally {
      header.getVersion = originalGetVersion;
    }

    report(id, 78, "Saving protected PDF…");
    const saved = await pdf.save();
    const buffer = toTransferable(saved);
    report(id, 100, "Done");
    const done: ProtectWorkerResponse = { id, type: "done", buffer, size: saved.byteLength };
    scope.postMessage(done, [buffer]);
  } catch (error) {
    const message =
      error instanceof Error && error.message
        ? error.message
        : "The PDF could not be password-protected. Try again with a different password.";
    const failed: ProtectWorkerResponse = { id, type: "error", message };
    scope.postMessage(failed);
  }
}

let queue: Promise<void> = Promise.resolve();

scope.addEventListener("message", (event: MessageEvent<ProtectWorkerRequest>) => {
  const { id, payload } = event.data;
  queue = queue.then(() => handle(id, payload)).catch(() => undefined);
});
