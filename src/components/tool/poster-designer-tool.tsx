"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Badge, Button, IconButton, ProgressBar, Segmented } from "@/components/ui";
import { Icon } from "@/components/icons";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { validateImageFile } from "@/lib/files";
import { cx } from "@/lib/cx";
import { createPdfFromImagePages } from "@/lib/pdf/client";
import { canvasToBlob, releaseCanvas } from "@/lib/pdf/render";
import {
  POSTER_LIMITS,
  POSTER_SIZES,
  clampElementToCanvas,
  createImageElement,
  createQrElement,
  createShapeElement,
  createTextElement,
  duplicateElement,
  elementAtPoint,
  fitImageBox,
  handlePositions,
  posterPdfPoints,
  reorderElement,
  resizeRect,
  rotationFromCenter,
  snapMove,
  toLocalDelta,
  type PosterAlign,
  type PosterDoc,
  type PosterElement,
  type PosterFont,
  type PosterHandle,
  type PosterImageElement,
  type PosterQrElement,
  type PosterShapeElement,
  type PosterShapeKind,
  type PosterTextElement,
  type ResizeCorner,
  type SnapGuide,
} from "@/lib/poster/model";
import { getPosterTemplate, POSTER_TEMPLATES, createPosterFromTemplate, type PosterTemplateId } from "@/lib/poster/templates";
import { posterFontStack, renderPoster, renderPosterToCanvas } from "@/lib/poster/render";

/* ───────────────────────────── Small controls ───────────────────────────── */

function NumberInput({
  label,
  value,
  onChange,
  min = -99999,
  max = 99999,
  step = 1,
  id,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  id?: string;
}) {
  const format = (input: number) => String(Math.round(input * 100) / 100);
  const [text, setText] = useState(format(value));
  useEffect(() => {
    setText(format(value));
  }, [value]);
  return (
    <label className="block">
      <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-faint">{label}</span>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={text}
        onChange={(event) => {
          const raw = event.target.value;
          setText(raw);
          const parsed = Number(raw);
          if (raw !== "" && Number.isFinite(parsed)) onChange(Math.min(max, Math.max(min, parsed)));
        }}
        onBlur={() => {
          const parsed = Number(text);
          if (text === "" || !Number.isFinite(parsed)) setText(format(value));
        }}
        className="mt-1 h-8 w-full rounded-lg border border-line-strong bg-paper px-2 text-xs font-medium text-ink focus-visible:outline-2 focus-visible:outline-brand"
      />
    </label>
  );
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const safe = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#000000";
  return (
    <label className="flex items-center gap-2 rounded-lg border border-line-strong bg-paper px-2 py-1.5">
      <input
        type="color"
        value={safe}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        className="h-6 w-8 shrink-0 cursor-pointer rounded border border-line-strong bg-transparent p-0"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[11px] font-semibold text-ink-soft">{label}</span>
        <span className="block font-mono text-[10px] uppercase text-ink-faint">{safe}</span>
      </span>
    </label>
  );
}

function Panel({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-3.5 shadow-card">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-[0.12em] text-ink-soft">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/* ───────────────────────────── Drag state ───────────────────────────── */

type DragKind = "move" | "resize" | "rotate";

interface DragState {
  kind: DragKind;
  pointerId: number;
  id: string;
  startDoc: PosterDoc;
  startElement: PosterElement;
  startX: number;
  startY: number;
  corner?: ResizeCorner;
  moved: boolean;
}

const EMPTY_GUIDES: SnapGuide[] = [];

export function PosterDesignerTool() {
  const [doc, setDoc] = useState<PosterDoc>(() => createPosterFromTemplate("event", 794, 1123));
  const docRef = useRef(doc);
  docRef.current = doc;
  const [past, setPast] = useState<PosterDoc[]>([]);
  const [future, setFuture] = useState<PosterDoc[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [guides, setGuides] = useState<SnapGuide[]>(EMPTY_GUIDES);
  const [templateId, setTemplateId] = useState<PosterTemplateId>("event");
  const [sizeId, setSizeId] = useState("a4-portrait");
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<"png" | "jpg" | "pdf">("png");
  const [exportScale, setExportScale] = useState("2");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [imageVersion, setImageVersion] = useState(0);
  const [fontTick, setFontTick] = useState(0);
  const [availableWidth, setAvailableWidth] = useState(620);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageWrapRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const imagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const loadedImageSrcRef = useRef<Map<string, string>>(new Map());
  const pendingImageSrcRef = useRef<Map<string, string>>(new Map());
  const dragRef = useRef<DragState | null>(null);
  const replaceImageRef = useRef<string | null>(null);

  const selected = doc.elements.find((element) => element.id === selectedId) ?? null;

  /* ── History ─────────────────────────────────────────────────────────── */

  const commit = (next: PosterDoc) => {
    const previous = docRef.current;
    if (next === previous) return;
    setPast((stack) => [...stack.slice(-49), previous]);
    setFuture([]);
    docRef.current = next;
    setDoc(next);
  };

  const commitSnapshot = (previous: PosterDoc) => {
    if (previous === docRef.current) return;
    setPast((stack) => [...stack.slice(-49), previous]);
    setFuture([]);
  };

  const updateDocLive = (next: PosterDoc) => {
    docRef.current = next;
    setDoc(next);
  };

  const undo = () => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast(past.slice(0, -1));
    setFuture((stack) => [docRef.current, ...stack.slice(0, 49)]);
    docRef.current = previous;
    setDoc(previous);
    setGuides(EMPTY_GUIDES);
  };

  const redo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture(future.slice(1));
    setPast((stack) => [...stack.slice(-49), docRef.current]);
    docRef.current = next;
    setDoc(next);
    setGuides(EMPTY_GUIDES);
  };

  const updateElement = (id: string, patch: Partial<PosterElement>, record = true) => {
    const current = docRef.current;
    const next: PosterDoc = {
      ...current,
      elements: current.elements.map((element) =>
        element.id === id ? ({ ...element, ...patch } as PosterElement) : element,
      ),
    };
    if (record) commit(next);
    else updateDocLive(next);
  };

  const updateSelected = (patch: Partial<PosterElement>, record = true) => {
    if (!selectedId) return;
    updateElement(selectedId, patch, record);
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    const current = docRef.current;
    const next: PosterDoc = { ...current, elements: current.elements.filter((element) => element.id !== selectedId) };
    commit(next);
    setSelectedId(null);
    setGuides(EMPTY_GUIDES);
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const current = docRef.current;
    if (current.elements.length >= POSTER_LIMITS.MAX_ELEMENTS) {
      setError(`A poster can hold up to ${POSTER_LIMITS.MAX_ELEMENTS} elements.`);
      return;
    }
    const copy = clampElementToCanvas(duplicateElement(selected, current.elements), current.width, current.height);
    commit({ ...current, elements: [...current.elements, copy] });
    setSelectedId(copy.id);
  };

  const addElement = (element: PosterElement) => {
    const current = docRef.current;
    if (current.elements.length >= POSTER_LIMITS.MAX_ELEMENTS) {
      setError(`A poster can hold up to ${POSTER_LIMITS.MAX_ELEMENTS} elements.`);
      return;
    }
    const offset = (current.elements.length % 8) * 18;
    const placed = clampElementToCanvas(
      {
        ...element,
        x: Math.min(Math.max(0, element.x + offset), Math.max(0, current.width - element.width)),
        y: Math.min(Math.max(0, element.y + offset), Math.max(0, current.height - element.height)),
      },
      current.width,
      current.height,
    );
    commit({ ...current, elements: [...current.elements, placed] });
    setSelectedId(placed.id);
    setGuides(EMPTY_GUIDES);
    setNotice(null);
    setError(null);
  };

  const handleAddText = (variant: "heading" | "body") => {
    const unit = Math.min(doc.width, doc.height) / 794;
    const width = Math.round(doc.width * (variant === "heading" ? 0.64 : 0.54));
    const fontSize = Math.round((variant === "heading" ? 58 : 26) * unit);
    addElement(
      createTextElement({
        id: `pending-${Date.now()}-${Math.random()}`,
        name: variant === "heading" ? "Heading" : "Paragraph",
        x: Math.round(doc.width * 0.1),
        y: Math.round(doc.height * 0.18),
        width,
        height: Math.round(fontSize * 2.6),
        text: variant === "heading" ? "Your headline" : "Add a short description here.",
        fontSize,
        color: doc.background === "#0b1622" || doc.background === "#2a1650" || doc.background === "#0e2a3a" || doc.background === "#511a2b" ? "#ffffff" : "#16242d",
      }),
    );
  };

  const handleAddShape = (shape: PosterShapeKind) => {
    const unit = Math.min(doc.width, doc.height) / 794;
    const width = Math.round((shape === "line" ? 340 : 240) * unit);
    const height = Math.round((shape === "line" ? 14 : shape === "ellipse" ? 200 : 160) * unit);
    addElement(
      createShapeElement({
        id: `pending-${Date.now()}-${Math.random()}`,
        name: shape === "line" ? "Line" : shape === "ellipse" ? "Ellipse" : "Rectangle",
        shape,
        x: Math.round((doc.width - width) / 2),
        y: Math.round((doc.height - height) / 2),
        width,
        height,
        fill: shape === "line" ? null : "#e09a2f",
        stroke: shape === "line" ? "#e09a2f" : null,
        strokeWidth: shape === "line" ? 6 : 0,
        radius: shape === "rect" ? 20 : 0,
      }),
    );
  };

  const handleAddQr = () => {
    const side = Math.round(Math.min(doc.width, doc.height) * 0.26);
    addElement(
      createQrElement({
        id: `pending-${Date.now()}-${Math.random()}`,
        name: "QR code",
        x: Math.round((doc.width - side) / 2),
        y: Math.round((doc.height - side) / 2),
        width: side,
        height: side,
        background: "#ffffff",
      }),
    );
  };

  const handleImageFile = async (file: File) => {
    setError(null);
    try {
      const meta = await validateImageFile(file, { maxBytes: POSTER_LIMITS.MAX_IMAGE_BYTES, label: "logo or image" });
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("The image could not be read."));
        reader.readAsDataURL(file);
      });
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error(`“${file.name}” could not be opened as an image.`));
        image.src = dataUrl;
      });
      const replaceId = replaceImageRef.current;
      replaceImageRef.current = null;
      if (replaceId && docRef.current.elements.some((element) => element.id === replaceId && element.type === "image")) {
        imagesRef.current.set(replaceId, image);
        loadedImageSrcRef.current.set(replaceId, dataUrl);
        updateElement(replaceId, { src: dataUrl });
        return;
      }
      const box = fitImageBox(image.naturalWidth, image.naturalHeight, docRef.current.width, docRef.current.height);
      const element = createImageElement({
        id: `pending-${Date.now()}-${Math.random()}`,
        name: meta.kind === "png" ? "Logo / image" : "Photo",
        src: dataUrl,
        x: Math.round((docRef.current.width - box.width) / 2),
        y: Math.round((docRef.current.height - box.height) / 2),
        width: box.width,
        height: box.height,
      });
      imagesRef.current.set(element.id, image);
      loadedImageSrcRef.current.set(element.id, dataUrl);
      addElement(element);
    } catch (cause) {
      replaceImageRef.current = null;
      setError(getErrorMessage(cause));
    }
  };

  /* ── Template & canvas size ──────────────────────────────────────────── */

  const applyTemplate = () => {
    const template = getPosterTemplate(templateId);
    const current = docRef.current;
    if (current.elements.length > 0) {
      const confirmed =
        typeof window === "undefined" ||
        window.confirm("Apply this template? It replaces the current poster content. You can undo afterwards.");
      if (!confirmed) return;
    }
    const next: PosterDoc = {
      width: current.width,
      height: current.height,
      background: template.background,
      elements: template.build(current.width, current.height, []),
    };
    commit(next);
    setSelectedId(null);
    setGuides(EMPTY_GUIDES);
    setTemplateNotice(`“${template.name}” template applied. Edit the placeholder text and add your own details.`);
    setError(null);
  };

  const applyPreset = (id: string) => {
    setSizeId(id);
    if (id === "custom") return;
    const preset = POSTER_SIZES.find((item) => item.id === id);
    if (!preset) return;
    resizeCanvas(preset.width, preset.height);
  };

  const resizeCanvas = (width: number, height: number) => {
    const w = Math.round(width);
    const h = Math.round(height);
    if (!Number.isFinite(w) || !Number.isFinite(h)) return;
    if (w < POSTER_LIMITS.MIN_SIZE || h < POSTER_LIMITS.MIN_SIZE || w > POSTER_LIMITS.MAX_SIZE || h > POSTER_LIMITS.MAX_SIZE) {
      setError(`Canvas width and height must be between ${POSTER_LIMITS.MIN_SIZE} and ${POSTER_LIMITS.MAX_SIZE} px.`);
      return;
    }
    setError(null);
    const current = docRef.current;
    if (current.width === w && current.height === h) return;
    commit({ ...current, width: w, height: h, elements: current.elements.map((element) => clampElementToCanvas(element, w, h)) });
  };

  /* ── Responsive preview scale & rendering ────────────────────────────── */

  useEffect(() => {
    const node = stageWrapRef.current;
    if (!node) return;
    const measure = () => setAvailableWidth(Math.max(200, node.clientWidth - 40));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const displayScale = Math.max(0.05, Math.min((availableWidth - 8) / doc.width, 640 / doc.height));

  useEffect(() => {
    let alive = true;
    if (typeof document === "undefined" || !("fonts" in document)) return;
    const loads = [
      document.fonts.load('400 32px "Noto Sans Bengali Print"'),
      document.fonts.load('700 32px "Noto Sans Bengali Print"'),
      document.fonts.ready,
    ];
    Promise.allSettled(loads).then(() => {
      if (alive) setFontTick((value) => value + 1);
    });
    return () => {
      alive = false;
    };
  }, []);

  const imageSignature = doc.elements
    .filter((element): element is PosterImageElement => element.type === "image")
    .map((element) => `${element.id}:${element.src.length}:${element.src.slice(-32)}`)
    .join("|");

  useEffect(() => {
    let cancelled = false;
    const wanted = new Map<string, string>();
    for (const element of docRef.current.elements) {
      if (element.type === "image") wanted.set(element.id, element.src);
    }
    for (const id of Array.from(imagesRef.current.keys())) {
      if (!wanted.has(id)) {
        imagesRef.current.delete(id);
        loadedImageSrcRef.current.delete(id);
        pendingImageSrcRef.current.delete(id);
      }
    }
    for (const [id, src] of wanted) {
      if (loadedImageSrcRef.current.get(id) === src) continue;
      if (pendingImageSrcRef.current.get(id) === src) continue;
      pendingImageSrcRef.current.set(id, src);
      const image = new Image();
      image.onload = () => {
        if (cancelled) return;
        pendingImageSrcRef.current.delete(id);
        imagesRef.current.set(id, image);
        loadedImageSrcRef.current.set(id, src);
        setImageVersion((value) => value + 1);
      };
      image.onerror = () => {
        if (cancelled) return;
        pendingImageSrcRef.current.delete(id);
      };
      image.src = src;
    }
    return () => {
      cancelled = true;
    };
  }, [imageSignature]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const backingScale = displayScale * Math.max(1, dpr);
    canvas.width = Math.max(1, Math.round(doc.width * backingScale));
    canvas.height = Math.max(1, Math.round(doc.height * backingScale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderPoster(ctx, doc, {
      scale: backingScale,
      uiScale: displayScale,
      images: imagesRef.current,
      selectedId,
      showSelection: true,
      guides,
    });
  }, [doc, selectedId, guides, displayScale, imageVersion, fontTick]);

  /* ── Pointer editing ─────────────────────────────────────────────────── */

  const pointFromEvent = (event: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const current = docRef.current;
    return {
      x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * current.width,
      y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * current.height,
    };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (busy || event.button > 0) return;
    const current = docRef.current;
    const point = pointFromEvent(event);
    const active = current.elements.find((element) => element.id === selectedId) ?? null;

    if (active && active.visible !== false) {
      const gap = 28 / displayScale;
      const handles = handlePositions(active, gap);
      const hitRadius = 12 / displayScale;
      const order: PosterHandle[] = ["rotate", "nw", "ne", "se", "sw"];
      for (const name of order) {
        const handle = handles[name];
        if (Math.hypot(point.x - handle.x, point.y - handle.y) <= hitRadius) {
          event.preventDefault();
          canvasRef.current?.setPointerCapture(event.pointerId);
          dragRef.current = {
            kind: name === "rotate" ? "rotate" : "resize",
            pointerId: event.pointerId,
            id: active.id,
            startDoc: current,
            startElement: active,
            startX: point.x,
            startY: point.y,
            corner: name === "rotate" ? undefined : (name as ResizeCorner),
            moved: false,
          };
          return;
        }
      }
    }

    const hit = elementAtPoint(current.elements, point.x, point.y);
    if (!hit) {
      setSelectedId(null);
      setGuides(EMPTY_GUIDES);
      return;
    }
    event.preventDefault();
    setSelectedId(hit.id);
    setError(null);
    canvasRef.current?.setPointerCapture(event.pointerId);
    dragRef.current = {
      kind: "move",
      pointerId: event.pointerId,
      id: hit.id,
      startDoc: current,
      startElement: hit,
      startX: point.x,
      startY: point.y,
      moved: false,
    };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const current = docRef.current;
    const point = pointFromEvent(event);
    const dx = point.x - drag.startX;
    const dy = point.y - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 1.2) return;
    drag.moved = true;

    if (drag.kind === "move") {
      const start = drag.startElement;
      const rect = { x: start.x + dx, y: start.y + dy, width: start.width, height: start.height };
      const others = drag.startDoc.elements
        .filter((element) => element.id !== drag.id && element.visible !== false)
        .map((element) => ({ x: element.x, y: element.y, width: element.width, height: element.height }));
      const snapped = snapMove(rect, others, { width: current.width, height: current.height }, 8 / displayScale);
      const x = Math.min(Math.max(0, snapped.x), Math.max(0, current.width - start.width));
      const y = Math.min(Math.max(0, snapped.y), Math.max(0, current.height - start.height));
      setGuides(snapped.guides);
      updateDocLive({
        ...current,
        elements: current.elements.map((element) => (element.id === drag.id ? { ...element, x, y } : element)),
      });
      return;
    }

    if (drag.kind === "rotate") {
      const start = drag.startElement;
      const cx = start.x + start.width / 2;
      const cy = start.y + start.height / 2;
      const rotation = rotationFromCenter(cx, cy, point.x, point.y);
      updateDocLive({
        ...current,
        elements: current.elements.map((element) => (element.id === drag.id ? { ...element, rotation } : element)),
      });
      return;
    }

    const start = drag.startElement;
    const corner = drag.corner ?? "se";
    if (start.rotation === 0) {
      const resized = resizeRect({ x: start.x, y: start.y, width: start.width, height: start.height }, corner, dx, dy, 16);
      const x = Math.max(0, Math.min(resized.x, current.width - 16));
      const y = Math.max(0, Math.min(resized.y, current.height - 16));
      const width = Math.max(16, Math.min(resized.width, current.width - x));
      const height = Math.max(16, Math.min(resized.height, current.height - y));
      updateDocLive({
        ...current,
        elements: current.elements.map((element) =>
          element.id === drag.id ? { ...element, x, y, width, height } : element,
        ),
      });
    } else {
      const local = toLocalDelta(start, dx, dy);
      const signX = corner === "ne" || corner === "se" ? 1 : -1;
      const signY = corner === "sw" || corner === "se" ? 1 : -1;
      const width = Math.max(16, start.width + signX * local.dx);
      const height = Math.max(16, start.height + signY * local.dy);
      const cx = start.x + start.width / 2;
      const cy = start.y + start.height / 2;
      const x = Math.max(0, Math.min(cx - width / 2, current.width - width));
      const y = Math.max(0, Math.min(cy - height / 2, current.height - height));
      const clampedWidth = Math.max(16, Math.min(width, current.width - x));
      const clampedHeight = Math.max(16, Math.min(height, current.height - y));
      updateDocLive({
        ...current,
        elements: current.elements.map((element) =>
          element.id === drag.id ? { ...element, x, y, width: clampedWidth, height: clampedHeight } : element,
        ),
      });
    }
  };

  const endDrag = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setGuides(EMPTY_GUIDES);
    if (canvasRef.current?.hasPointerCapture(event.pointerId)) {
      canvasRef.current.releasePointerCapture(event.pointerId);
    }
    if (drag.moved) commitSnapshot(drag.startDoc);
  };

  /* ── Keyboard shortcuts ──────────────────────────────────────────────── */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (!selectedId) return;
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        deleteSelected();
        return;
      }
      if (event.key === "Escape") {
        setSelectedId(null);
        return;
      }
      if (mod && event.key.toLowerCase() === "d") {
        event.preventDefault();
        duplicateSelected();
        return;
      }
      if (event.key.startsWith("Arrow")) {
        const step = event.shiftKey ? 10 : 1;
        const current = docRef.current;
        const active = current.elements.find((element) => element.id === selectedId);
        if (!active) return;
        event.preventDefault();
        const dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
        const dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
        const x = Math.max(0, Math.min(active.x + dx, current.width - active.width));
        const y = Math.max(0, Math.min(active.y + dy, current.height - active.height));
        if (x !== active.x || y !== active.y) updateSelected({ x, y });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  /* ── Export ──────────────────────────────────────────────────────────── */

  const handleExport = async () => {
    setBusy("Preparing your poster…");
    setError(null);
    setNotice(null);
    let exportCanvas: HTMLCanvasElement | null = null;
    try {
      if (typeof document !== "undefined" && document.fonts) await document.fonts.ready;
      const current = docRef.current;
      if (exportFormat === "pdf") {
        setBusy("Rendering pages for the PDF…");
        exportCanvas = renderPosterToCanvas(current, imagesRef.current, 2);
        const jpeg = await canvasToBlob(exportCanvas, "image/jpeg", 0.92);
        const points = posterPdfPoints(current.width, current.height, sizeId);
        const result = await createPdfFromImagePages(
          [
            {
              bytes: await jpeg.arrayBuffer(),
              kind: "jpeg",
              widthPt: points.width,
              heightPt: points.height,
            },
          ],
          "Poster",
        );
        downloadBlob(result.blob, "poster.pdf");
        setNotice(
          `Downloaded poster.pdf — one page, ${(points.width / 72 * 25.4).toFixed(1)} × ${(points.height / 72 * 25.4).toFixed(1)} mm. The PDF is a high-resolution image of your poster.`,
        );
      } else {
        const scale = Number(exportScale);
        if (current.width * scale > 12000 || current.height * scale > 12000) {
          throw new Error("This export would be larger than 12,000 pixels on one side. Choose a smaller scale.");
        }
        exportCanvas = renderPosterToCanvas(current, imagesRef.current, scale);
        if (exportFormat === "png") {
          const blob = await canvasToBlob(exportCanvas, "image/png");
          downloadBlob(blob, "poster.png");
          setNotice(`Downloaded poster.png (${exportCanvas.width} × ${exportCanvas.height} px).`);
        } else {
          const blob = await canvasToBlob(exportCanvas, "image/jpeg", 0.92);
          downloadBlob(blob, "poster.jpg");
          setNotice(`Downloaded poster.jpg (${exportCanvas.width} × ${exportCanvas.height} px).`);
        }
      }
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      if (exportCanvas) releaseCanvas(exportCanvas);
      setBusy(null);
    }
  };

  /* ── Derived export info ─────────────────────────────────────────────── */

  const exportInfo = (() => {
    if (exportFormat === "pdf") {
      const points = posterPdfPoints(doc.width, doc.height, sizeId);
      return `PDF page ${(points.width / 72 * 25.4).toFixed(1)} × ${(points.height / 72 * 25.4).toFixed(1)} mm (raster image, 2×)`;
    }
    const scale = Number(exportScale);
    return `${Math.round(doc.width * scale)} × ${Math.round(doc.height * scale)} px`;
  })();

  const layers = [...doc.elements].reverse();

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card p-2.5 shadow-card">
        <Button
          variant="secondary"
          size="sm"
          icon="undo"
          onClick={undo}
          disabled={past.length === 0 || Boolean(busy)}
          aria-label="Undo"
        >
          Undo
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon="redo"
          onClick={redo}
          disabled={future.length === 0 || Boolean(busy)}
          aria-label="Redo"
        >
          Redo
        </Button>
        <span className="mx-0.5 hidden h-6 w-px bg-line sm:block" />
        <Button variant="secondary" size="sm" icon="plus" onClick={() => handleAddText("heading")} disabled={Boolean(busy)}>
          Text
        </Button>
        <Button variant="secondary" size="sm" icon="shapes" onClick={() => handleAddShape("rect")} disabled={Boolean(busy)}>
          Rectangle
        </Button>
        <Button variant="secondary" size="sm" icon="plus" onClick={() => handleAddShape("ellipse")} disabled={Boolean(busy)}>
          Circle
        </Button>
        <Button variant="secondary" size="sm" icon="plus" onClick={() => handleAddShape("line")} disabled={Boolean(busy)}>
          Line
        </Button>
        <Button variant="secondary" size="sm" icon="qr" onClick={handleAddQr} disabled={Boolean(busy)}>
          QR code
        </Button>
        <Button
          variant="secondary"
          size="sm"
          icon="image"
          onClick={() => {
            replaceImageRef.current = null;
            imageInputRef.current?.click();
          }}
          disabled={Boolean(busy)}
        >
          Add image
        </Button>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          aria-label="Upload logo or image"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void handleImageFile(file);
          }}
        />
        <span className="ml-auto flex items-center gap-2">
          {selected && (
            <>
              <IconButton
                icon="copy"
                label="Duplicate selected element"
                size="sm"
                onClick={duplicateSelected}
                disabled={Boolean(busy)}
              />
              <IconButton
                icon="trash"
                label="Delete selected element"
                size="sm"
                variant="secondary"
                onClick={deleteSelected}
                disabled={Boolean(busy)}
              />
            </>
          )}
          <Badge>{doc.elements.length} elements</Badge>
        </span>
      </div>

      {error && <Alert tone="error" title="Could not finish that action">{error}</Alert>}
      {templateNotice && (
        <Alert tone="info" action={<IconButton icon="x" label="Dismiss" size="xs" variant="ghost" onClick={() => setTemplateNotice(null)} />}>
          {templateNotice}
        </Alert>
      )}

      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)_268px]">
        {/* Left column: templates, layers, canvas */}
        <div className="space-y-4">
          <Panel title="Templates">
            <label htmlFor="poster-template" className="sr-only">
              Poster template
            </label>
            <select
              id="poster-template"
              value={templateId}
              onChange={(event) => setTemplateId(event.target.value as PosterTemplateId)}
              className="h-9 w-full rounded-lg border border-line-strong bg-paper px-2 text-xs font-medium text-ink"
            >
              {POSTER_TEMPLATES.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
              {getPosterTemplate(templateId).description}
            </p>
            <Button variant="secondary" size="sm" className="mt-2 w-full" onClick={applyTemplate} disabled={Boolean(busy)}>
              <Icon name="sparkle" className="h-3.5 w-3.5" />
              Apply template
            </Button>
          </Panel>

          <Panel title="Canvas">
            <label htmlFor="poster-size" className="sr-only">
              Canvas size
            </label>
            <select
              id="poster-size"
              value={sizeId}
              onChange={(event) => applyPreset(event.target.value)}
              className="h-9 w-full rounded-lg border border-line-strong bg-paper px-2 text-xs font-medium text-ink"
            >
              {POSTER_SIZES.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                  {preset.paper ? ` · ${preset.paper}` : ""}
                </option>
              ))}
              <option value="custom">Custom size</option>
            </select>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <NumberInput
                label="Width px"
                id="poster-width"
                value={doc.width}
                min={POSTER_LIMITS.MIN_SIZE}
                max={POSTER_LIMITS.MAX_SIZE}
                onChange={(value) => {
                  setSizeId("custom");
                  resizeCanvas(value, doc.height);
                }}
              />
              <NumberInput
                label="Height px"
                id="poster-height"
                value={doc.height}
                min={POSTER_LIMITS.MIN_SIZE}
                max={POSTER_LIMITS.MAX_SIZE}
                onChange={(value) => {
                  setSizeId("custom");
                  resizeCanvas(doc.width, value);
                }}
              />
            </div>
            <div className="mt-2">
              <ColorInput
                label="Background colour"
                value={doc.background}
                onChange={(color) => commit({ ...docRef.current, background: color })}
              />
            </div>
          </Panel>

          <Panel title={`Layers (${doc.elements.length})`}>
            {layers.length === 0 ? (
              <p className="text-xs leading-relaxed text-ink-faint">
                No elements yet. Apply a template or add text, shapes, a QR code or an image.
              </p>
            ) : (
              <ul className="max-h-64 space-y-1 overflow-auto pr-0.5">
                {layers.map((element) => (
                  <li key={element.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedId(element.id)}
                      className={cx(
                        "flex min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-medium transition-colors",
                        element.id === selectedId ? "bg-brand-soft text-brand-deep" : "text-ink-soft hover:bg-paper",
                        element.visible === false && "opacity-50",
                      )}
                    >
                      <Icon
                        name={
                          element.type === "text"
                            ? "text"
                            : element.type === "image"
                              ? "image"
                              : element.type === "qr"
                                ? "qr"
                                : "shapes"
                        }
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span className="truncate">{element.name}</span>
                    </button>
                    <IconButton
                      icon={element.visible === false ? "eyeOff" : "eye"}
                      label={element.visible === false ? `Show ${element.name}` : `Hide ${element.name}`}
                      size="xs"
                      variant="ghost"
                      onClick={() => updateElement(element.id, { visible: element.visible === false })}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        {/* Centre: canvas stage */}
        <div className="min-w-0 space-y-3">
          <div
            ref={stageWrapRef}
            className="flex min-h-[420px] items-center justify-center overflow-hidden rounded-2xl border border-line bg-paper-deep/70 p-2 sm:p-4"
          >
            <canvas
              ref={canvasRef}
              aria-label="Poster design canvas"
              className="max-w-full touch-none rounded-md shadow-[0_10px_40px_-12px_rgba(22,36,45,0.4)]"
              style={{
                width: `${Math.round(doc.width * displayScale)}px`,
                height: `${Math.round(doc.height * displayScale)}px`,
                cursor: dragRef.current ? "grabbing" : "default",
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            />
          </div>
          <p className="text-center text-[11px] leading-relaxed text-ink-faint">
            Click an element to select it · drag to move (snaps to guides) · drag corner handles to resize · drag the
            round handle to rotate · arrow keys nudge · Delete removes · Delete/Backspace, Ctrl+D duplicate, Ctrl+Z undo.
          </p>

          <Panel title="Export">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Format</span>
                <Segmented
                  ariaLabel="Export format"
                  value={exportFormat}
                  onChange={(value) => setExportFormat(value)}
                  options={[
                    { value: "png", label: "PNG" },
                    { value: "jpg", label: "JPG" },
                    { value: "pdf", label: "PDF" },
                  ]}
                />
              </div>
              {exportFormat !== "pdf" && (
                <div>
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Resolution</span>
                  <Segmented
                    ariaLabel="Export scale"
                    value={exportScale}
                    onChange={(value) => setExportScale(value)}
                    options={[
                      { value: "1", label: "1×" },
                      { value: "2", label: "2×" },
                      { value: "3", label: "3×" },
                    ]}
                  />
                </div>
              )}
              <Button
                onClick={() => void handleExport()}
                disabled={Boolean(busy) || doc.elements.length === 0}
                icon="download"
                aria-label={`Download poster as ${exportFormat.toUpperCase()}`}
              >
                Download poster
              </Button>
            </div>
            <p className="mt-2 text-xs text-ink-faint">
              Output: {exportInfo}. Exports happen in your browser; no watermark is added.
            </p>
            {busy && <ProgressBar className="mt-2" indeterminate label={busy} />}
            {notice && (
              <Alert tone="success" className="mt-2.5">
                {notice}
              </Alert>
            )}
          </Panel>
        </div>

        {/* Right column: properties */}
        <div className="space-y-4">
          {selected ? (
            <Panel
              title="Selected element"
              actions={<Badge tone="brand">{selected.type}</Badge>}
            >
              <label className="block">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Layer name</span>
                <input
                  type="text"
                  value={selected.name}
                  maxLength={60}
                  onChange={(event) => updateSelected({ name: event.target.value })}
                  className="mt-1 h-8 w-full rounded-lg border border-line-strong bg-paper px-2 text-xs font-medium text-ink"
                />
              </label>

              <div className="mt-2 grid grid-cols-2 gap-2">
                <NumberInput label="X" value={Math.round(selected.x)} onChange={(x) => updateSelected({ x: Math.min(Math.max(0, x), doc.width - selected.width) })} />
                <NumberInput label="Y" value={Math.round(selected.y)} onChange={(y) => updateSelected({ y: Math.min(Math.max(0, y), doc.height - selected.height) })} />
                <NumberInput label="Width" value={Math.round(selected.width)} min={16} max={doc.width} onChange={(width) => updateSelected({ width: Math.min(width, doc.width - selected.x) })} />
                <NumberInput label="Height" value={Math.round(selected.height)} min={16} max={doc.height} onChange={(height) => updateSelected({ height: Math.min(height, doc.height - selected.y) })} />
                <NumberInput label="Rotation °" value={selected.rotation} min={0} max={359} onChange={(rotation) => updateSelected({ rotation })} />
                <NumberInput label="Opacity %" value={Math.round(selected.opacity * 100)} min={5} max={100} onChange={(percent) => updateSelected({ opacity: percent / 100 })} />
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                <IconButton icon="arrowUp" label="Bring forward" size="sm" onClick={() => commit({ ...docRef.current, elements: reorderElement(docRef.current.elements, selected.id, "up") })} />
                <IconButton icon="arrowDown" label="Send backward" size="sm" onClick={() => commit({ ...docRef.current, elements: reorderElement(docRef.current.elements, selected.id, "down") })} />
                <Button variant="secondary" size="sm" onClick={() => commit({ ...docRef.current, elements: reorderElement(docRef.current.elements, selected.id, "top") })}>
                  Bring to front
                </Button>
                <Button variant="secondary" size="sm" onClick={() => commit({ ...docRef.current, elements: reorderElement(docRef.current.elements, selected.id, "bottom") })}>
                  Send to back
                </Button>
              </div>

              {selected.type === "text" && (
                <TextProperties element={selected} onUpdate={(patch) => updateSelected(patch)} />
              )}
              {selected.type === "shape" && (
                <ShapeProperties element={selected} onUpdate={(patch) => updateSelected(patch)} />
              )}
              {selected.type === "image" && (
                <ImageProperties
                  element={selected}
                  onUpdate={(patch) => updateSelected(patch)}
                  onReplace={() => {
                    replaceImageRef.current = selected.id;
                    imageInputRef.current?.click();
                  }}
                />
              )}
              {selected.type === "qr" && (
                <QrProperties element={selected} onUpdate={(patch) => updateSelected(patch)} />
              )}
            </Panel>
          ) : (
            <Panel title="Properties">
              <p className="text-xs leading-relaxed text-ink-faint">
                Select an element on the poster or from the layer list to edit its text, colours, position and size.
              </p>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-ink-soft">
                <li>• Text uses the site&apos;s self-hosted Manrope, Newsreader and Noto Sans Bengali fonts.</li>
                <li>• QR codes are generated on your device with a built-in encoder.</li>
                <li>• Images stay in this browser tab and are never uploaded.</li>
              </ul>
            </Panel>
          )}

          <Panel title="Design tips">
            <ul className="space-y-1.5 text-[11px] leading-relaxed text-ink-soft">
              <li>• Keep the main title under 6 words so it stays readable from across a corridor.</li>
              <li>• Use the alignment guides to line text and cards up with the page edges.</li>
              <li>• Apply a template only after saving your work — it replaces the current layout, but Undo brings it back.</li>
              <li>• For print jobs ask the press which size and resolution they need; 2× PNG/JPG is usually plenty for A4.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── Property editors ───────────────────────────── */

function TextProperties({
  element,
  onUpdate,
}: {
  element: PosterTextElement;
  onUpdate: (patch: Partial<PosterTextElement>) => void;
}) {
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3">
      <label className="block">
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Text</span>
        <textarea
          value={element.text}
          rows={4}
          maxLength={1200}
          onChange={(event) => onUpdate({ text: event.target.value })}
          aria-label="Text content"
          className="mt-1 w-full resize-y rounded-lg border border-line-strong bg-paper px-2 py-1.5 text-xs leading-relaxed text-ink focus-visible:outline-2 focus-visible:outline-brand"
        />
      </label>
      <div>
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Font</span>
        <Segmented
          ariaLabel="Font family"
          size="sm"
          value={element.fontFamily}
          onChange={(value: PosterFont) => onUpdate({ fontFamily: value })}
          options={[
            { value: "sans", label: "Sans" },
            { value: "serif", label: "Serif" },
            { value: "bangla", label: "Bangla" },
          ]}
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <NumberInput label="Font size px" value={element.fontSize} min={8} max={420} onChange={(fontSize) => onUpdate({ fontSize })} />
        <NumberInput label="Line height" value={element.lineHeight} min={0.8} max={2.4} step={0.05} onChange={(lineHeight) => onUpdate({ lineHeight })} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Segmented
          ariaLabel="Font weight"
          size="sm"
          value={element.fontWeight === 700 ? "bold" : "regular"}
          onChange={(value) => onUpdate({ fontWeight: value === "bold" ? 700 : 400 })}
          options={[
            { value: "regular", label: "Regular" },
            { value: "bold", label: "Bold" },
          ]}
        />
        <Segmented
          ariaLabel="Text alignment"
          size="sm"
          value={element.align}
          onChange={(value: PosterAlign) => onUpdate({ align: value })}
          options={[
            { value: "left", label: "Left" },
            { value: "center", label: "Center" },
            { value: "right", label: "Right" },
          ]}
        />
      </div>
      <ColorInput label="Text colour" value={element.color} onChange={(color) => onUpdate({ color })} />
      <p className="text-[10px] leading-relaxed text-ink-faint">
        Preview font: <span style={{ fontFamily: posterFontStack(element.fontFamily) }}>{element.fontFamily === "bangla" ? "বাংলা লেখা দেখতে কেমন" : "The quick brown fox 123"}</span>
      </p>
    </div>
  );
}

function ShapeProperties({
  element,
  onUpdate,
}: {
  element: PosterShapeElement;
  onUpdate: (patch: Partial<PosterShapeElement>) => void;
}) {
  const isLine = element.shape === "line";
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3">
      <div>
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Shape</span>
        <Segmented
          ariaLabel="Shape type"
          size="sm"
          value={element.shape}
          onChange={(value: PosterShapeKind) => onUpdate({ shape: value })}
          options={[
            { value: "rect", label: "Rectangle" },
            { value: "ellipse", label: "Ellipse" },
            { value: "line", label: "Line" },
          ]}
        />
      </div>
      {!isLine && (
        <>
          <label className="flex items-center justify-between gap-2 rounded-lg border border-line-strong bg-paper px-2 py-1.5 text-xs font-medium text-ink-soft">
            <span>Filled</span>
            <input
              type="checkbox"
              checked={element.fill !== null}
              onChange={(event) => onUpdate({ fill: event.target.checked ? "#e09a2f" : null })}
            />
          </label>
          {element.fill !== null && (
            <ColorInput label="Fill colour" value={element.fill} onChange={(fill) => onUpdate({ fill })} />
          )}
        </>
      )}
      <label className="flex items-center justify-between gap-2 rounded-lg border border-line-strong bg-paper px-2 py-1.5 text-xs font-medium text-ink-soft">
        <span>Outline</span>
        <input
          type="checkbox"
          checked={element.stroke !== null && (isLine || element.strokeWidth > 0)}
          onChange={(event) =>
            onUpdate(
              event.target.checked
                ? { stroke: isLine ? "#16242d" : "#16242d", strokeWidth: Math.max(element.strokeWidth, isLine ? 6 : 3) }
                : { stroke: null, strokeWidth: 0 },
            )
          }
        />
      </label>
      {(element.stroke !== null || isLine) && (
        <>
          <ColorInput label={isLine ? "Line colour" : "Outline colour"} value={element.stroke ?? "#16242d"} onChange={(stroke) => onUpdate({ stroke })} />
          <div className="grid grid-cols-2 gap-2">
            <NumberInput label="Outline width" value={element.strokeWidth} min={0} max={80} onChange={(strokeWidth) => onUpdate({ strokeWidth })} />
            {element.shape === "rect" && (
              <NumberInput label="Corner radius" value={element.radius} min={0} max={400} onChange={(radius) => onUpdate({ radius })} />
            )}
          </div>
        </>
      )}
    </div>
  );
}

function ImageProperties({
  element,
  onUpdate,
  onReplace,
}: {
  element: PosterImageElement;
  onUpdate: (patch: Partial<PosterImageElement>) => void;
  onReplace: () => void;
}) {
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3">
      <div>
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Fit</span>
        <Segmented
          ariaLabel="Image fit"
          size="sm"
          value={element.fit}
          onChange={(value: "cover" | "contain") => onUpdate({ fit: value })}
          options={[
            { value: "cover", label: "Fill frame" },
            { value: "contain", label: "Fit inside" },
          ]}
        />
      </div>
      <NumberInput label="Corner radius" value={element.radius} min={0} max={400} onChange={(radius) => onUpdate({ radius })} />
      <Button variant="secondary" size="sm" icon="image" className="w-full" onClick={onReplace}>
        Replace with a new image
      </Button>
      <p className="text-[10px] leading-relaxed text-ink-faint">
        Only upload logos and photos you have permission to use. Nothing is sent to a server.
      </p>
    </div>
  );
}

function QrProperties({
  element,
  onUpdate,
}: {
  element: PosterQrElement;
  onUpdate: (patch: Partial<PosterQrElement>) => void;
}) {
  return (
    <div className="mt-3 space-y-2 border-t border-line pt-3">
      <label className="block">
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-ink-faint">Encoded text or link</span>
        <textarea
          value={element.value}
          rows={3}
          maxLength={1200}
          onChange={(event) => onUpdate({ value: event.target.value })}
          aria-label="QR content"
          placeholder="https://example.com/register"
          className="mt-1 w-full resize-y rounded-lg border border-line-strong bg-paper px-2 py-1.5 text-xs leading-relaxed text-ink focus-visible:outline-2 focus-visible:outline-brand"
        />
      </label>
      <div className="grid grid-cols-1 gap-2">
        <ColorInput label="QR colour" value={element.color} onChange={(color) => onUpdate({ color })} />
        <ColorInput label="QR background" value={element.background} onChange={(background) => onUpdate({ background })} />
      </div>
      <NumberInput
        label="Quiet zone %"
        value={Math.round(element.margin * 100)}
        min={0}
        max={25}
        onChange={(percent) => onUpdate({ margin: percent / 100 })}
      />
    </div>
  );
}
