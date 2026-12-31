"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { describePdfOpenError, loadPdfJs } from "@/lib/pdf/pdfjs";
import { validatePdfFile } from "@/lib/files";

export interface SinglePdf {
  file: File;
  name: string;
  size: number;
  doc: PDFDocumentProxy;
}

/**
 * Shared state for tools that work on one PDF at a time: validates the
 * signature, opens it with PDF.js and cleans up the previous document.
 */
export function useSinglePdf() {
  const [pdf, setPdf] = useState<SinglePdf | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currentRef = useRef<PDFDocumentProxy | null>(null);

  const dispose = useCallback(() => {
    const previous = currentRef.current;
    currentRef.current = null;
    if (previous) void previous.loadingTask.destroy().catch(() => undefined);
  }, []);

  useEffect(() => dispose, [dispose]);

  const open = useCallback(
    async (file: File) => {
      setError(null);
      setLoading(true);
      try {
        const validated = await validatePdfFile(file);
        const pdfjs = await loadPdfJs();
        const doc = await pdfjs.getDocument({ data: new Uint8Array(validated.bytes) }).promise;
        dispose();
        currentRef.current = doc;
        setPdf({ file, name: validated.name, size: validated.size, doc });
        return true;
      } catch (cause) {
        setError(describePdfOpenError(cause, file.name));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [dispose],
  );

  const clear = useCallback(() => {
    dispose();
    setPdf(null);
    setError(null);
  }, [dispose]);

  return { pdf, loading, error, setError, open, clear };
}
