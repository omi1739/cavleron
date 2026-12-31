"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Alert, Badge, Button, ProgressBar, Segmented, Toggle } from "@/components/ui";
import { Icon } from "@/components/icons";
import { PdfThumbnail } from "@/components/pdf/pdf-thumbnail";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { useSinglePdf } from "@/components/pdf/use-single-pdf";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { formatBytes, stripExtension } from "@/lib/format";
import { LIMITS, validatePdfFile } from "@/lib/files";
import { describePdfOpenError, loadPdfJs } from "@/lib/pdf/pdfjs";
import { hasEncryptMarker } from "@/lib/pdf/insights";
import { cancelProtect, encryptPdf, PROTECT_LIMITS, type ProtectPermissions } from "@/lib/pdf/protect";
import { cancelPdfProcessing, createPdfFromImagePages } from "@/lib/pdf/client";
import { canvasToBlob, releaseCanvas, renderPdfPageToCanvas } from "@/lib/pdf/render";

type ProtectMode = "protect" | "unlock";

const UNLOCK_DPI = 150;
const UNLOCK_JPEG_QUALITY = 0.88;
const UNLOCK_PAGE_LIMIT = 300;

interface UnlockResult {
  blob: Blob;
  name: string;
  size: number;
  pageCount: number;
}

export function PdfProtectTool() {
  const [mode, setMode] = useState<ProtectMode>("protect");
  const { pdf, loading, error: openError, open, clear } = useSinglePdf();

  // ── Protect form state ───────────────────────────────────────────────
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [permissions, setPermissions] = useState<ProtectPermissions>({
    printing: true,
    copying: false,
    modifying: false,
    annotating: true,
  });
  const [protecting, setProtecting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [protectedFile, setProtectedFile] = useState<{ blob: Blob; name: string; size: number; pageCount: number } | null>(null);

  // ── Unlock state ─────────────────────────────────────────────────────
  const [unlockFile, setUnlockFile] = useState<{ name: string; size: number; bytes: ArrayBuffer; looksEncrypted: boolean } | null>(null);
  const [unlockOpening, setUnlockOpening] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockProgress, setUnlockProgress] = useState(0);
  const [unlockLabel, setUnlockLabel] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockInputError, setUnlockInputError] = useState<string | null>(null);
  const [unlockResult, setUnlockResult] = useState<UnlockResult | null>(null);
  const cancelRef = useRef(false);
  const taskRef = useRef<{ cancel: () => void } | null>(null);

  useEffect(() => {
    setProtectedFile(null);
    setError(null);
    setPassword("");
    setConfirm("");
    setOwnerPassword("");
  }, [pdf?.name, pdf?.size]);

  useEffect(() => {
    setUnlockResult(null);
    setUnlockError(null);
    setUnlockPassword("");
    setAuthorized(false);
  }, [unlockFile?.name, unlockFile?.size]);

  useEffect(
    () => () => {
      cancelRef.current = true;
      try {
        taskRef.current?.cancel();
      } catch {
        // Render already finished.
      }
      cancelProtect();
      cancelPdfProcessing();
    },
    [],
  );

  // ── Protect handlers ─────────────────────────────────────────────────
  const runProtect = async () => {
    if (!pdf || protecting) return;
    setError(null);
    setProtectedFile(null);
    const pw = password;
    if (pw.length < PROTECT_LIMITS.MIN_PASSWORD_LENGTH) {
      setError(`Use a password of at least ${PROTECT_LIMITS.MIN_PASSWORD_LENGTH} characters so it cannot be guessed easily.`);
      return;
    }
    if (pw.length > PROTECT_LIMITS.MAX_PASSWORD_LENGTH) {
      setError(`Use a password of ${PROTECT_LIMITS.MAX_PASSWORD_LENGTH} characters or fewer.`);
      return;
    }
    if (pw !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    if (ownerPassword.length > PROTECT_LIMITS.MAX_PASSWORD_LENGTH) {
      setError(`The owner password must be ${PROTECT_LIMITS.MAX_PASSWORD_LENGTH} characters or fewer.`);
      return;
    }
    if (ownerPassword && ownerPassword === pw) {
      setError("The owner password should be different from the open password. Leave it empty if you do not need one.");
      return;
    }
    if (pdf.doc.numPages > PROTECT_LIMITS.MAX_PAGES) {
      setError(`This PDF has more than ${PROTECT_LIMITS.MAX_PAGES.toLocaleString()} pages, which is over this tool's safety limit.`);
      return;
    }
    setProtecting(true);
    setProgress(0);
    setProgressLabel("Preparing PDF…");
    try {
      const bytes = await pdf.file.arrayBuffer();
      const output = await encryptPdf(
        {
          bytes,
          userPassword: pw,
          ownerPassword: ownerPassword || undefined,
          permissions,
        },
        ({ value, label }) => {
          setProgress(value);
          if (label) setProgressLabel(label);
        },
      );
      setProtectedFile({
        blob: output.blob,
        name: `${stripExtension(pdf.name) || "document"}-protected.pdf`,
        size: output.size,
        pageCount: pdf.doc.numPages,
      });
      setPassword("");
      setConfirm("");
      setOwnerPassword("");
    } catch (cause) {
      const cancelled = cause instanceof Error && (cause as { code?: string }).code === "cancelled";
      if (!cancelled) setError(getErrorMessage(cause, "The PDF could not be password-protected."));
    } finally {
      setProtecting(false);
    }
  };

  const handleCancelProtect = () => {
    cancelProtect();
    setProtecting(false);
  };

  // ── Unlock handlers ──────────────────────────────────────────────────
  const pickUnlockFile = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setUnlockError(null);
    setUnlockInputError(null);
    setUnlockResult(null);
    setUnlockOpening(true);
    try {
      const validated = await validatePdfFile(file);
      setUnlockFile({
        name: validated.name,
        size: validated.size,
        bytes: validated.bytes,
        looksEncrypted: hasEncryptMarker(new Uint8Array(validated.bytes)),
      });
    } catch (cause) {
      setUnlockFile(null);
      setUnlockError(getErrorMessage(cause, "This file could not be read as a PDF."));
    } finally {
      setUnlockOpening(false);
    }
  };

  const handleCancelUnlock = () => {
    cancelRef.current = true;
    try {
      taskRef.current?.cancel();
    } catch {
      // Render already finished.
    }
    cancelPdfProcessing();
    setUnlocking(false);
  };

  const runUnlock = async () => {
    if (!unlockFile || unlocking) return;
    setUnlockError(null);
    setUnlockInputError(null);
    setUnlockResult(null);
    if (!authorized) {
      setUnlockInputError("Confirm that you own this document or have permission to remove its password.");
      return;
    }
    setUnlocking(true);
    setUnlockProgress(0);
    setUnlockLabel("Opening PDF…");
    cancelRef.current = false;

    let doc: PDFDocumentProxy | null = null;
    let loadingTask: ReturnType<Awaited<ReturnType<typeof loadPdfJs>>["getDocument"]> | null = null;
    try {
      const pdfjs = await loadPdfJs();
      loadingTask = pdfjs.getDocument({
        data: new Uint8Array(unlockFile.bytes.slice(0)),
        password: unlockPassword || undefined,
      });
      try {
        doc = await loadingTask.promise;
      } catch (cause) {
        const name = cause instanceof Error ? cause.name : "";
        if (name === "PasswordException") {
          throw new Error(
            unlockPassword
              ? "That password did not unlock this PDF. Check for typos and try again with the password that opens the document."
              : "This PDF is locked with a password. Enter the password that opens it — this tool cannot guess or bypass passwords.",
          );
        }
        throw new Error(describePdfOpenError(cause, unlockFile.name));
      }
      const pageCount = doc.numPages;
      if (pageCount > UNLOCK_PAGE_LIMIT) {
        throw new Error(
          `This PDF has ${pageCount} pages. Removing a password rebuilds each page as an image and is limited to ${UNLOCK_PAGE_LIMIT} pages in one go — use PDF Split to work in parts.`,
        );
      }
      const baseName = stripExtension(unlockFile.name) || "document";
      const pages: Array<{ bytes: ArrayBuffer; kind: "jpeg"; widthPt: number; heightPt: number }> = [];
      for (let index = 0; index < pageCount; index += 1) {
        if (cancelRef.current) throw new Error("cancelled");
        const pageNumber = index + 1;
        setUnlockLabel(`Rendering page ${pageNumber} of ${pageCount}…`);
        const page = await doc.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const canvas = await renderPdfPageToCanvas(page, {
          dpi: UNLOCK_DPI,
          whiteBackground: true,
          onTask: (task) => {
            taskRef.current = task;
            if (cancelRef.current && task) task.cancel();
          },
          isCancelled: () => cancelRef.current,
        });
        try {
          if (cancelRef.current) throw new Error("cancelled");
          const blob = await canvasToBlob(canvas, "image/jpeg", UNLOCK_JPEG_QUALITY);
          pages.push({
            bytes: await blob.arrayBuffer(),
            kind: "jpeg",
            widthPt: viewport.width,
            heightPt: viewport.height,
          });
        } finally {
          releaseCanvas(canvas);
        }
        setUnlockProgress(Math.round(((index + 1) / pageCount) * 78));
      }
      if (cancelRef.current) throw new Error("cancelled");
      setUnlockLabel("Writing unlocked copy…");
      const output = await createPdfFromImagePages(pages, `${baseName} (unlocked copy)`, ({ value }) => {
        setUnlockProgress(78 + Math.round((Math.max(0, Math.min(100, value)) / 100) * 22));
      });
      if (cancelRef.current) throw new Error("cancelled");
      setUnlockResult({
        blob: output.blob,
        name: `${baseName}-unlocked.pdf`,
        size: output.size,
        pageCount: output.pageCount,
      });
    } catch (cause) {
      if (!cancelRef.current) {
        const message = cause instanceof Error ? cause.message : "";
        setUnlockError(message && message !== "cancelled" ? message : getErrorMessage(cause, "The password could not be removed from this PDF."));
      }
    } finally {
      taskRef.current = null;
      setUnlocking(false);
      if (loadingTask) void loadingTask.destroy().catch(() => undefined);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
        <span className="mb-1.5 block text-[13px] font-semibold text-ink">What do you want to do?</span>
        <Segmented
          ariaLabel="Protection action"
          value={mode}
          onChange={(value) => setMode(value)}
          options={[
            { value: "protect", label: "Password-protect a PDF", icon: "lock" },
            { value: "unlock", label: "Remove a password (unlock copy)", icon: "undo" },
          ]}
        />
        <p className="mt-2 text-xs leading-relaxed text-ink-faint">
          {mode === "protect"
            ? "Adds a password you choose so the PDF cannot be opened without it. Everything happens on your device — passwords are never sent anywhere."
            : "Creates an unlocked copy only when you know the current password and are authorised to remove it. This tool never guesses, cracks or bypasses passwords."}
        </p>
      </div>

      {mode === "protect" ? (
        <>
          {error && <Alert tone="error" title="Could not protect this PDF">{error}</Alert>}
          {openError && <Alert tone="error" title="Could not open the new PDF">{openError}</Alert>}

          {!pdf ? (
            <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
              <FileDropzone
                accept="application/pdf,.pdf"
                onFiles={(files) => {
                  if (files[0]) void open(files[0]);
                }}
                title={loading ? "Opening PDF…" : "Drop a PDF here to protect it, or tap to choose one"}
                hint="PDF only · up to 100 MB · never uploaded"
                icon="lock"
                disabled={loading}
              />
              {loading && <p className="mt-3 text-xs font-medium text-ink-soft">Checking the file and counting pages…</p>}
              <div className="mt-4 flex flex-wrap gap-2 text-xs text-ink-faint">
                <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Opens with a password you choose</span>
                <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> AES-256 encryption</span>
                <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Optional print / copy / edit permissions</span>
              </div>
              <p className="mt-4 text-[11px] leading-relaxed text-ink-faint">
                Already-protected PDFs cannot be re-protected here. To change the password, first create an unlocked copy
                with the current password (you must be authorised), then protect that copy.
              </p>
            </div>
          ) : (
            <>
              <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
                <div className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-paper text-brand">
                    <Icon name="file" className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink" title={pdf.name}>{pdf.name}</p>
                    <p className="text-[11px] text-ink-faint">{pdf.doc.numPages} pages · {formatBytes(pdf.size)}</p>
                  </div>
                  <button
                    type="button"
                    disabled={protecting}
                    onClick={clear}
                    className="rounded text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2 disabled:opacity-50"
                  >
                    Change PDF
                  </button>
                </div>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="protect-password" className="block text-[13px] font-semibold text-ink">
                      Open password <span className="font-normal text-danger">(required)</span>
                    </label>
                    <input
                      id="protect-password"
                      type={showPasswords ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="new-password"
                      maxLength={PROTECT_LIMITS.MAX_PASSWORD_LENGTH}
                      placeholder="At least 4 characters"
                      className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="protect-confirm" className="block text-[13px] font-semibold text-ink">
                      Confirm password
                    </label>
                    <input
                      id="protect-confirm"
                      type={showPasswords ? "text" : "password"}
                      value={confirm}
                      onChange={(event) => setConfirm(event.target.value)}
                      autoComplete="new-password"
                      maxLength={PROTECT_LIMITS.MAX_PASSWORD_LENGTH}
                      placeholder="Type it again"
                      className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
                    />
                  </div>
                </div>

                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink-soft">
                  <input
                    type="checkbox"
                    checked={showPasswords}
                    onChange={(event) => setShowPasswords(event.target.checked)}
                    className="h-4 w-4 accent-[#0c6b52]"
                  />
                  Show passwords while typing
                </label>

                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((value) => !value)}
                    aria-expanded={showAdvanced}
                    className="text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2"
                  >
                    {showAdvanced ? "Hide owner password" : "Advanced: set a separate owner password"}
                  </button>
                  {showAdvanced && (
                    <div className="mt-2.5">
                      <label htmlFor="protect-owner" className="block text-[13px] font-semibold text-ink">
                        Owner password <span className="font-normal text-ink-faint">(optional)</span>
                      </label>
                      <input
                        id="protect-owner"
                        type={showPasswords ? "text" : "password"}
                        value={ownerPassword}
                        onChange={(event) => setOwnerPassword(event.target.value)}
                        autoComplete="new-password"
                        maxLength={PROTECT_LIMITS.MAX_PASSWORD_LENGTH}
                        placeholder="Only needed to change permissions later"
                        className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
                      />
                      <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                        If left empty, the open password is also used as the owner password, so anyone with the open
                        password can change permissions.
                      </p>
                    </div>
                  )}
                </div>

                <fieldset className="mt-4 rounded-2xl border border-line bg-paper/60 p-3">
                  <legend className="px-1 text-[12px] font-bold uppercase tracking-wide text-ink-faint">
                    Permissions for people who enter the open password
                  </legend>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <Toggle id="perm-print" checked={permissions.printing} onChange={(value) => setPermissions((p) => ({ ...p, printing: value }))} label="Printing" />
                    <Toggle id="perm-copy" checked={permissions.copying} onChange={(value) => setPermissions((p) => ({ ...p, copying: value }))} label="Copy text & graphics" />
                    <Toggle id="perm-modify" checked={permissions.modifying} onChange={(value) => setPermissions((p) => ({ ...p, modifying: value }))} label="Edit the document" />
                    <Toggle id="perm-annotate" checked={permissions.annotating} onChange={(value) => setPermissions((p) => ({ ...p, annotating: value }))} label="Add comments / fill forms" />
                  </div>
                  <p className="mt-2.5 text-[11px] leading-relaxed text-ink-faint">
                    Permissions are enforced by well-behaved PDF readers only — they are a courtesy flag, not a security
                    guarantee. The open password is what actually protects the file. Do not rely on permissions alone
                    for sensitive documents.
                  </p>
                </fieldset>

                <div className="mt-4 border-t border-line pt-4">
                  {protecting ? (
                    <div className="space-y-2.5">
                      <ProgressBar value={progress} label={progressLabel || "Encrypting PDF…"} />
                      <Button variant="secondary" size="sm" icon="x" onClick={handleCancelProtect}>Cancel</Button>
                    </div>
                  ) : (
                    <Button className="w-full" size="lg" icon="lock" onClick={() => void runProtect()}>
                      Protect PDF with password
                    </Button>
                  )}
                </div>

                {protectedFile && (
                  <div className="animate-fade-up mt-4 rounded-2xl border border-ok/30 bg-ok-soft/40 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-ink">Protected PDF is ready</h3>
                      <Badge tone="ok">{formatBytes(protectedFile.size)}</Badge>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-ink-soft">
                      Encrypted with AES-256. Keep the password safe — there is no recovery backdoor, and nobody
                      (including this tool) can open the file without it. Test opening the download before replacing your
                      original.
                    </p>
                    <Button className="mt-3 w-full" icon="download" onClick={() => downloadBlob(protectedFile.blob, protectedFile.name)}>
                      Download {protectedFile.name}
                    </Button>
                  </div>
                )}
              </section>

              <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
                <h2 className="text-sm font-bold text-ink">First page preview</h2>
                <p className="mt-0.5 text-xs text-ink-faint">The locked copy will show the same pages once opened with your password.</p>
                <div className="mt-3 flex justify-center rounded-2xl bg-paper-deep/60 p-3">
                  <PdfThumbnail doc={pdf.doc} pageNumber={1} width={260} height={280} className="h-[280px] w-full max-w-[260px]" />
                </div>
              </section>
            </>
          )}
        </>
      ) : (
        <>
          {unlockError && <Alert tone="error" title="Could not unlock this PDF">{unlockError}</Alert>}
          {unlockInputError && <Alert tone="warning" title="One more thing">{unlockInputError}</Alert>}

          {!unlockFile ? (
            <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
              <FileDropzone
                accept="application/pdf,.pdf"
                onFiles={(files) => void pickUnlockFile(files)}
                title={unlockOpening ? "Checking the file…" : "Drop the protected PDF here, or tap to choose one"}
                hint="PDF only · up to 100 MB · needs the password that opens it"
                icon="lock"
                disabled={unlockOpening}
              />
              <div className="mt-4 flex flex-wrap gap-2 text-xs text-ink-faint">
                <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Uses the password you already know</span>
                <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> No guessing, cracking or bypassing</span>
                <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Flattened unlocked copy you can keep</span>
              </div>
              <div className="mt-4 rounded-xl border border-accent/40 bg-accent-soft px-3.5 py-2.5 text-xs leading-relaxed text-accent-deep">
                <strong>When is this appropriate?</strong> Only for documents you own, documents you have written
                permission to modify, or your own copies where you have lost the password. Removing protection from
                someone else&apos;s document without permission may be unlawful.
              </div>
            </div>
          ) : (
            <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-paper text-brand">
                  <Icon name="file" className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-ink" title={unlockFile.name}>{unlockFile.name}</p>
                  <p className="text-[11px] text-ink-faint">{formatBytes(unlockFile.size)}</p>
                </div>
                <button
                  type="button"
                  disabled={unlocking}
                  onClick={() => setUnlockFile(null)}
                  className="rounded text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2 disabled:opacity-50"
                >
                  Change PDF
                </button>
              </div>

              {!unlockFile.looksEncrypted && (
                <Alert tone="info" className="mt-3">
                  This PDF does not appear to be encrypted. You can still rebuild a flattened copy, but there may be no
                  password to remove. If the file opens without a password and you only need to edit it, use the PDF Page
                  Manager or PDF Annotate tools instead — they keep text selectable.
                </Alert>
              )}

              <div className="mt-4">
                <label htmlFor="unlock-password" className="block text-[13px] font-semibold text-ink">
                  Current password <span className="font-normal text-ink-faint">(leave empty only if it opens without one)</span>
                </label>
                <input
                  id="unlock-password"
                  type="password"
                  value={unlockPassword}
                  onChange={(event) => setUnlockPassword(event.target.value)}
                  autoComplete="off"
                  maxLength={PROTECT_LIMITS.MAX_PASSWORD_LENGTH}
                  placeholder="The password that opens this PDF"
                  className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
                />
              </div>

              <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-lg border border-line-strong bg-paper px-3 py-2.5 text-xs leading-relaxed text-ink-soft">
                <input
                  id="unlock-authorized"
                  type="checkbox"
                  checked={authorized}
                  onChange={(event) => setAuthorized(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#0c6b52]"
                />
                <span>
                  I own this document, or I have permission from its owner to remove its password. I am not trying to
                  bypass access controls on someone else&apos;s file.
                </span>
              </label>

              <Alert tone="warning" title="The unlocked copy is flattened" className="mt-3">
                To remove the password without bypassing it, each page is drawn as an image at {UNLOCK_DPI} DPI and
                rebuilt into a new PDF. The copy opens without a password and has no restrictions, but text is no longer
                selectable or searchable, links and forms are flattened, and up to {UNLOCK_PAGE_LIMIT} pages are supported
                per run. Your original file is not changed.
              </Alert>

              <div className="mt-4 border-t border-line pt-4">
                {unlocking ? (
                  <div className="space-y-2.5">
                    <ProgressBar value={unlockProgress} label={unlockLabel || "Unlocking PDF…"} />
                    <Button variant="secondary" size="sm" icon="x" onClick={handleCancelUnlock}>Cancel</Button>
                  </div>
                ) : (
                  <Button
                    className="w-full"
                    size="lg"
                    icon="lock"
                    onClick={() => void runUnlock()}
                    disabled={!authorized}
                  >
                    Remove password and build unlocked copy
                  </Button>
                )}
                {!authorized && !unlocking && (
                  <p className="mt-2 text-center text-[11px] text-ink-faint">Tick the permission box above to continue.</p>
                )}
              </div>

              {unlockResult && (
                <div className="animate-fade-up mt-4 rounded-2xl border border-ok/30 bg-ok-soft/40 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-ink">Unlocked copy is ready</h3>
                    <Badge tone="ok">{formatBytes(unlockResult.size)}</Badge>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-ink-soft">
                    {unlockResult.pageCount} page{unlockResult.pageCount === 1 ? "" : "s"} · opens without a password ·
                    flattened images at {UNLOCK_DPI} DPI. Keep your original protected file if you ever need the
                    selectable text.
                  </p>
                  <Button className="mt-3 w-full" icon="download" onClick={() => downloadBlob(unlockResult.blob, unlockResult.name)}>
                    Download {unlockResult.name}
                  </Button>
                </div>
              )}

              <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">
                Files stay in this browser tab and are processed on your device. Nothing is uploaded, and passwords are
                never stored or sent anywhere.
              </p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
