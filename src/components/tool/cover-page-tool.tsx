"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, Field, Segmented } from "@/components/ui";
import { downloadBlob, downloadText } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { validateImageFile } from "@/lib/files";
import { formatDate } from "@/lib/format";
import {
  COVER_DOC_TYPES,
  COVER_LIMITS,
  COVER_TEMPLATES,
  emptyFields,
  newDesignId,
  templateStyle,
  type CoverDesign,
  type CoverDocType,
  type CoverFieldKey,
} from "@/lib/cover/design";
import { canvasToPngBlob, renderCoverCanvas } from "@/lib/cover/render";
import { parseCoverBackup, serializeCoverBackup } from "@/lib/cover/validate";
import { cancelPdfProcessing, createPdfFromImages } from "@/lib/pdf/client";
import { deleteDesign, listSavedDesigns, saveDesign } from "@/lib/storage/designs";

const FIELD_UI: Array<{ key: CoverFieldKey; label: string; placeholder: string; wide?: boolean }> = [
  { key: "university", label: "University / institution", placeholder: "Example University", wide: true },
  { key: "department", label: "Department", placeholder: "Department of Physics" },
  { key: "courseCode", label: "Course code", placeholder: "PHY 101" },
  { key: "courseTitle", label: "Course title", placeholder: "Physics I" },
  { key: "title", label: "Main title", placeholder: "Assignment", wide: true },
  { key: "subtitle", label: "Subtitle / topic", placeholder: "Experiment 3: Simple pendulum", wide: true },
  { key: "studentName", label: "Student name", placeholder: "Ayesha Rahman" },
  { key: "studentId", label: "Student ID", placeholder: "2024-1-60-1234" },
  { key: "section", label: "Section / batch", placeholder: "Section B" },
  { key: "teacher", label: "Teacher", placeholder: "Dr. Kamal Uddin" },
  { key: "teacherDesignation", label: "Designation", placeholder: "Assistant Professor" },
  { key: "submissionDate", label: "Submission date", placeholder: "30 December 2026" },
  { key: "note", label: "Footer note (optional)", placeholder: "Submitted in partial fulfilment…", wide: true },
];

/** Resize an uploaded logo into a small PNG data URL, keeping designs light. */
async function logoToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const ratio = bitmap.width / bitmap.height || 1;
    const targetHeight = Math.min(360, bitmap.height);
    const targetWidth = Math.max(1, Math.round(targetHeight * ratio));
    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser cannot resize the logo image.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("The logo image could not be prepared.");
    if (blob.size > 2_000_000) throw new Error("That logo image is too large. Choose a smaller or simpler logo.");
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("The logo image could not be read."));
      reader.readAsDataURL(blob);
    });
  } finally {
    bitmap.close();
  }
}

export function CoverPageTool() {
  const [design, setDesign] = useState<CoverDesign>(() => ({
    version: 1,
    id: newDesignId(),
    name: "My cover page",
    docType: "assignment",
    fields: emptyFields("assignment"),
    style: templateStyle("classic"),
    logo: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }));
  const [saved, setSaved] = useState<CoverDesign[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const previewRef = useRef<HTMLCanvasElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const refreshSaved = useCallback(async () => {
    try {
      setSaved(await listSavedDesigns());
    } catch (err) {
      setNotice(getErrorMessage(err, "Saved designs could not be listed on this device."));
    }
  }, []);

  useEffect(() => {
    void refreshSaved();
  }, [refreshSaved]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const rendered = await renderCoverCanvas(design, 900);
          if (cancelled) return;
          const target = previewRef.current;
          if (!target) return;
          target.width = rendered.width;
          target.height = rendered.height;
          target.getContext("2d")?.drawImage(rendered, 0, 0);
        } catch {
          /* the preview keeps the last good frame */
        }
      })();
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [design]);

  const patchDesign = (change: Partial<CoverDesign>) =>
    setDesign((current) => ({ ...current, ...change, updatedAt: Date.now() }));

  const patchFields = (key: CoverFieldKey, value: string) =>
    setDesign((current) => ({
      ...current,
      fields: { ...current.fields, [key]: value.slice(0, COVER_LIMITS.fieldChars) },
      updatedAt: Date.now(),
    }));

  const chooseDocType = (docType: CoverDocType) => {
    const preset = COVER_DOC_TYPES.find((item) => item.id === docType);
    setDesign((current) => {
      const previousDefault = COVER_DOC_TYPES.find((item) => item.id === current.docType)?.title ?? "";
      const keepCustom = current.fields.title.trim() !== "" && current.fields.title !== previousDefault;
      return {
        ...current,
        docType,
        fields: { ...current.fields, title: keepCustom ? current.fields.title : (preset?.title ?? "") },
        updatedAt: Date.now(),
      };
    });
  };

  const onLogoFile = async (file: File) => {
    setError(null);
    try {
      await validateImageFile(file, { allowed: ["png", "jpeg", "webp"], label: "logo" });
      const dataUrl = await logoToDataUrl(file);
      setDesign((current) => ({
        ...current,
        logo: { dataUrl, heightPct: current.logo?.heightPct ?? 10, align: current.logo?.align ?? "center" },
        updatedAt: Date.now(),
      }));
    } catch (err) {
      setError(getErrorMessage(err, "That logo could not be added. Try a PNG, JPG or WebP image."));
    }
  };

  const handleSave = async () => {
    setError(null);
    setNotice(null);
    try {
      const next = { ...design, updatedAt: Date.now() };
      await saveDesign(next);
      setDesign(next);
      setNotice(`“${next.name}” was saved in this browser.`);
      await refreshSaved();
    } catch (err) {
      setError(getErrorMessage(err, "The design could not be saved in this browser."));
    }
  };

  const openSaved = (item: CoverDesign) => {
    setError(null);
    setNotice(`Opened “${item.name}”.`);
    const preset = COVER_DOC_TYPES.find((entry) => entry.id === item.docType);
    if (preset) chooseDocType(item.docType);
    setDesign({ ...item });
  };

  const handleDeleteSaved = async (id: string) => {
    try {
      await deleteDesign(id);
      await refreshSaved();
      setNotice("The saved design was deleted from this device.");
    } catch (err) {
      setError(getErrorMessage(err, "The saved design could not be deleted."));
    }
  };

  const handleImportBackup = async (file: File) => {
    setError(null);
    setNotice(null);
    try {
      if (file.size > COVER_LIMITS.designFileBytes + 64) throw new Error("This design file is too large to be a cover page backup.");
      const text = await file.text();
      const parsed = parseCoverBackup(text);
      if (!parsed.ok) throw new Error(parsed.error);
      setDesign({ ...parsed.design, id: newDesignId() });
      setNotice("Design imported. Press Save to keep a copy in this browser.");
    } catch (err) {
      setError(getErrorMessage(err, "That file is not a valid cover page design backup."));
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  const exportBackup = () => downloadText(serializeCoverBackup(design), `${design.name || "cover-design"}.json`, "application/json");

  const renderForExport = async () => {
    const canvas = await renderCoverCanvas(design, 1240);
    const blob = await canvasToPngBlob(canvas);
    return { blob, width: canvas.width, height: canvas.height };
  };

  const downloadPng = async () => {
    if (busy) return;
    setError(null);
    setBusy("png");
    try {
      const { blob } = await renderForExport();
      downloadBlob(blob, `${design.name || "cover-page"}.png`);
    } catch (err) {
      setError(getErrorMessage(err, "The cover page image could not be created."));
    } finally {
      setBusy(null);
    }
  };

  const downloadPdf = async () => {
    if (busy) return;
    setError(null);
    setBusy("pdf");
    try {
      const { blob, width, height } = await renderForExport();
      const bytes = await blob.arrayBuffer();
      const pdf = await createPdfFromImages(
        [{ id: "cover", bytes, kind: "png", width, height, rotation: 0 }],
        { pageSize: "a4", orientation: "portrait", marginMm: 0, quality: "original" },
      );
      downloadBlob(pdf.blob, `${design.name || "cover-page"}.pdf`);
    } catch (err) {
      setError(getErrorMessage(err, "The cover page PDF could not be created."));
    } finally {
      cancelPdfProcessing();
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <Alert tone="error" title="Could not finish that">
          {error}
        </Alert>
      )}
      {notice && <Alert tone="info">{notice}</Alert>}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start">
        <div className="space-y-4">
          <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
            <h2 className="font-display text-xl font-semibold text-ink">Cover details</h2>
            <div className="mt-3">
              <Field label="Document type">
                <Segmented
                  ariaLabel="Document type"
                  size="sm"
                  value={design.docType}
                  onChange={chooseDocType}
                  options={COVER_DOC_TYPES.map((item) => ({ value: item.id, label: item.label }))}
                />
              </Field>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Design name" htmlFor="cover-name" className="sm:col-span-2">
                <input
                  id="cover-name"
                  className="input-base"
                  value={design.name}
                  maxLength={COVER_LIMITS.nameChars}
                  onChange={(event) => patchDesign({ name: event.target.value })}
                />
              </Field>
              {FIELD_UI.map((field) => (
                <Field key={field.key} label={field.label} htmlFor={`cover-${field.key}`} className={field.wide ? "sm:col-span-2" : undefined}>
                  <input
                    id={`cover-${field.key}`}
                    className="input-base"
                    placeholder={field.placeholder}
                    value={design.fields[field.key]}
                    onChange={(event) => patchFields(field.key, event.target.value)}
                  />
                </Field>
              ))}
            </div>
          </section>

          <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
            <h2 className="font-display text-xl font-semibold text-ink">Look and feel</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Template" htmlFor="cover-template">
                <select
                  id="cover-template"
                  className="input-base"
                  value={design.style.template}
                  onChange={(event) =>
                    patchDesign({ style: { ...templateStyle(event.target.value as CoverDesign["style"]["template"]), accent: design.style.accent } })
                  }
                >
                  {COVER_TEMPLATES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Border" htmlFor="cover-border">
                <select
                  id="cover-border"
                  className="input-base"
                  value={design.style.border}
                  onChange={(event) => patchDesign({ style: { ...design.style, border: event.target.value as CoverDesign["style"]["border"] } })}
                >
                  <option value="none">None</option>
                  <option value="single">Single line</option>
                  <option value="double">Double line</option>
                  <option value="frame">Accent frame</option>
                </select>
              </Field>
              <Field label="Accent colour" htmlFor="cover-accent">
                <input
                  id="cover-accent"
                  type="color"
                  className="h-10 w-full cursor-pointer rounded-lg border border-line-strong bg-card p-1"
                  value={design.style.accent}
                  onChange={(event) => patchDesign({ style: { ...design.style, accent: event.target.value } })}
                />
              </Field>
              <Field label="Text colour" htmlFor="cover-ink">
                <input
                  id="cover-ink"
                  type="color"
                  className="h-10 w-full cursor-pointer rounded-lg border border-line-strong bg-card p-1"
                  value={design.style.ink}
                  onChange={(event) => patchDesign({ style: { ...design.style, ink: event.target.value } })}
                />
              </Field>
              <Field label="Fonts">
                <Segmented
                  ariaLabel="Font style"
                  size="sm"
                  value={design.style.font}
                  onChange={(font) => patchDesign({ style: { ...design.style, font } })}
                  options={[
                    { value: "mixed", label: "Mixed" },
                    { value: "serif", label: "Serif" },
                    { value: "sans", label: "Sans" },
                  ]}
                />
              </Field>
              <Field label="Alignment">
                <Segmented
                  ariaLabel="Text alignment"
                  size="sm"
                  value={design.style.align}
                  onChange={(align) => patchDesign({ style: { ...design.style, align } })}
                  options={[
                    { value: "center", label: "Centre" },
                    { value: "left", label: "Left" },
                  ]}
                />
              </Field>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              {COVER_TEMPLATES.find((item) => item.id === design.style.template)?.hint} Bangla and English text both
              render in the page’s own fonts.
            </p>
          </section>

          <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
            <h2 className="font-display text-xl font-semibold text-ink">Logo</h2>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const picked = event.target.files?.[0];
                event.target.value = "";
                if (picked) void onLogoFile(picked);
              }}
            />
            {!design.logo ? (
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                Add your own university, department or club logo — images stay in your browser. Do not use logos you are
                not allowed to reproduce.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={design.logo.dataUrl} alt="Uploaded logo preview" className="h-14 w-auto rounded border border-line bg-white p-1" />
                  <span className="text-xs text-ink-faint">Shown at {design.logo.heightPct}% of page height</span>
                </div>
                <div>
                  <label htmlFor="cover-logo-height" className="text-[13px] font-semibold text-ink">
                    Logo size
                  </label>
                  <input
                    id="cover-logo-height"
                    className="range mt-1"
                    type="range"
                    min={COVER_LIMITS.logoHeightMin}
                    max={COVER_LIMITS.logoHeightMax}
                    step={0.5}
                    value={design.logo.heightPct}
                    onChange={(event) =>
                      patchDesign({ logo: { ...design.logo!, heightPct: Number(event.target.value) } })
                    }
                  />
                </div>
                <Segmented
                  ariaLabel="Logo alignment"
                  size="sm"
                  value={design.logo.align}
                  onChange={(align) => patchDesign({ logo: { ...design.logo!, align } })}
                  options={[
                    { value: "left", label: "Left" },
                    { value: "center", label: "Centre" },
                    { value: "right", label: "Right" },
                  ]}
                />
                <Button variant="ghost" size="sm" icon="trash" onClick={() => patchDesign({ logo: null })}>
                  Remove logo
                </Button>
              </div>
            )}
            <div className="mt-3">
              <Button variant="secondary" size="sm" icon="upload" onClick={() => logoInputRef.current?.click()}>
                {design.logo ? "Replace logo" : "Upload logo"}
              </Button>
            </div>
          </section>
        </div>

        <div className="space-y-4 lg:sticky lg:top-4">
          <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-ink">Preview</h2>
              <Badge tone="brand">A4</Badge>
            </div>
            <div className="mt-3 flex justify-center rounded-xl border border-line bg-paper-deep/40 p-3">
              {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role */}
              <canvas
                ref={previewRef}
                role="img"
                aria-label="Cover page preview"
                className="h-auto max-h-[70vh] w-auto max-w-full rounded-lg bg-white shadow-card"
              />
            </div>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <Button size="lg" icon="download" onClick={() => void downloadPdf()} disabled={Boolean(busy)}>
                {busy === "pdf" ? "Building PDF…" : "Download A4 PDF"}
              </Button>
              <Button variant="secondary" icon="download" onClick={() => void downloadPng()} disabled={Boolean(busy)}>
                {busy === "png" ? "Rendering PNG…" : "Download PNG"}
              </Button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              The PDF is one A4 page at full resolution — no watermark. Both files are built in your browser; nothing is
              uploaded.
            </p>
          </section>

          <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
            <h2 className="font-display text-lg font-semibold text-ink">Save, back up and reopen</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" icon="save" onClick={() => void handleSave()}>
                Save design
              </Button>
              <Button variant="secondary" size="sm" icon="download" onClick={exportBackup}>
                Export backup (.json)
              </Button>
              <Button variant="secondary" size="sm" icon="upload" onClick={() => importInputRef.current?.click()}>
                Import backup
              </Button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) => {
                  const picked = event.target.files?.[0];
                  if (picked) void handleImportBackup(picked);
                }}
              />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-faint">
              Designs are stored in this browser (IndexedDB) and are not encrypted — do not save personal or sensitive
              details on a shared device. Imported backup files are strictly checked before use.
            </p>
            {saved.length > 0 && (
              <ul className="mt-3 space-y-2">
                {saved.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-paper/70 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-ink">{item.name}</p>
                      <p className="text-[11px] text-ink-faint">Updated {formatDate(item.updatedAt)}</p>
                    </div>
                    <div className="flex gap-1.5">
                      <Button variant="secondary" size="sm" icon="folder" onClick={() => openSaved(item)}>
                        Open
                      </Button>
                      <Button variant="ghost" size="sm" icon="trash" onClick={() => void handleDeleteSaved(item.id)}>
                        Delete
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
