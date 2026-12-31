"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, Divider, Field, Segmented, Toggle } from "@/components/ui";
import { downloadBlob, downloadText } from "@/lib/download";
import { buildQrMatrix, drawQrMatrix, qrToSvg, type QrEcc } from "@/lib/qr";

type QrMode = "text" | "wifi" | "email" | "phone";

const SIZES = [256, 512, 1024, 2048] as const;
const ECC_OPTIONS: Array<{ value: QrEcc; label: string }> = [
  { value: "L", label: "L (7%)" },
  { value: "M", label: "M (15%)" },
  { value: "Q", label: "Q (25%)" },
  { value: "H", label: "H (30%)" },
];

function escapeWifi(value: string): string {
  return value.replace(/([\\;,:""])/g, "\\$1");
}

function detectSuspiciousScheme(value: string): string | null {
  const match = /^\s*([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(value);
  if (!match) return null;
  const scheme = match[1].toLowerCase();
  if (["javascript", "data", "vbscript", "file"].includes(scheme)) {
    return `This content uses the "${scheme}:" scheme, which can be dangerous if opened on a device. Double-check before sharing this QR code.`;
  }
  return null;
}

export function QrCodeTool() {
  const [mode, setMode] = useState<QrMode>("text");
  const [text, setText] = useState("https://student-toolkit.pages.dev");
  const [wifiSsid, setWifiSsid] = useState("");
  const [wifiPassword, setWifiPassword] = useState("");
  const [wifiAuth, setWifiAuth] = useState<"WPA" | "WEP" | "nopass">("WPA");
  const [wifiHidden, setWifiHidden] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [phone, setPhone] = useState("");

  const [ecc, setEcc] = useState<QrEcc>("M");
  const [color, setColor] = useState("#111827");
  const [background, setBackground] = useState("#ffffff");
  const [transparent, setTransparent] = useState(false);
  const [marginPct, setMarginPct] = useState(8);
  const [exportSize, setExportSize] = useState<number>(1024);
  const [copied, setCopied] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const payload = useMemo(() => {
    if (mode === "text") return text.trim();
    if (mode === "phone") {
      const cleaned = phone.trim();
      return cleaned ? `tel:${cleaned}` : "";
    }
    if (mode === "email") {
      const to = emailTo.trim();
      if (!to) return "";
      const params = new URLSearchParams();
      if (emailSubject.trim()) params.set("subject", emailSubject.trim());
      if (emailBody.trim()) params.set("body", emailBody.trim());
      const query = params.toString();
      return `mailto:${to}${query ? `?${query}` : ""}`;
    }
    const ssid = wifiSsid.trim();
    if (!ssid) return "";
    const parts = [`T:${wifiAuth}`, `S:${escapeWifi(ssid)}`];
    if (wifiAuth !== "nopass" && wifiPassword) parts.push(`P:${escapeWifi(wifiPassword)}`);
    if (wifiHidden) parts.push("H:true");
    return `WIFI:${parts.join(";")};;`;
  }, [mode, text, phone, emailTo, emailSubject, emailBody, wifiSsid, wifiPassword, wifiAuth, wifiHidden]);

  const warning = useMemo(() => (mode === "text" ? detectSuspiciousScheme(payload) : null), [mode, payload]);

  const qrResult = useMemo(() => {
    if (!payload) return { matrix: null, error: null };
    try {
      return { matrix: buildQrMatrix(payload, ecc), error: null };
    } catch (error) {
      return {
        matrix: null,
        error: error instanceof Error ? error.message : "Could not build a QR code for this content.",
      };
    }
  }, [payload, ecc]);

  const style = useMemo(
    () => ({
      color,
      background: transparent ? null : background,
      margin: marginPct / 100,
    }),
    [color, background, transparent, marginPct],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const size = 320;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    if (!qrResult.matrix) return;
    drawQrMatrix(ctx, qrResult.matrix, 0, 0, size, style);
  }, [qrResult.matrix, style]);

  async function handleCopy() {
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked in some contexts.
    }
  }

  function handleDownloadSvg() {
    if (!qrResult.matrix) return;
    const svg = qrToSvg(qrResult.matrix, {
      ...style,
      pixelSize: exportSize,
      title: "QR code generated with Student Toolkit",
    });
    downloadText(svg, "qr-code.svg", "image/svg+xml;charset=utf-8");
  }

  function handleDownloadPng() {
    if (!qrResult.matrix) return;
    const canvas = document.createElement("canvas");
    canvas.width = exportSize;
    canvas.height = exportSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawQrMatrix(ctx, qrResult.matrix, 0, 0, exportSize, style);
    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, `qr-code-${exportSize}.png`);
    }, "image/png");
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-5 rounded-2xl border border-line bg-card p-5 shadow-soft sm:p-6">
        <Field label="Content type">
          <Segmented
            ariaLabel="QR code content type"
            value={mode}
            onChange={setMode}
            options={[
              { value: "text", label: "Text / URL" },
              { value: "wifi", label: "Wi-Fi" },
              { value: "email", label: "Email" },
              { value: "phone", label: "Phone" },
            ]}
          />
        </Field>

        {mode === "text" && (
          <Field
            label="Text or URL"
            htmlFor="qr-text"
            hint="Supports English, Bangla (UTF-8) and links up to 4,000 characters."
          >
            <textarea
              id="qr-text"
              rows={4}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Paste a website link or type text…"
              className="w-full rounded-xl border border-line-strong bg-paper px-3.5 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            />
          </Field>
        )}

        {mode === "wifi" && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Network name (SSID)" htmlFor="qr-ssid">
                <input
                  id="qr-ssid"
                  type="text"
                  value={wifiSsid}
                  onChange={(event) => setWifiSsid(event.target.value)}
                  placeholder="Campus-WiFi"
                  className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                />
              </Field>
              <Field label="Security" htmlFor="qr-wifi-auth">
                <select
                  id="qr-wifi-auth"
                  value={wifiAuth}
                  onChange={(event) => setWifiAuth(event.target.value as "WPA" | "WEP" | "nopass")}
                  className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                >
                  <option value="WPA">WPA / WPA2 / WPA3</option>
                  <option value="WEP">WEP</option>
                  <option value="nopass">Open (no password)</option>
                </select>
              </Field>
            </div>
            {wifiAuth !== "nopass" && (
              <Field
                label="Password"
                htmlFor="qr-wifi-pass"
                hint="Encoded directly inside the QR image in your browser — never sent anywhere."
              >
                <input
                  id="qr-wifi-pass"
                  type="text"
                  value={wifiPassword}
                  onChange={(event) => setWifiPassword(event.target.value)}
                  placeholder="Network password"
                  className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
                />
              </Field>
            )}
            <Toggle checked={wifiHidden} onChange={setWifiHidden} label="Hidden network" id="qr-wifi-hidden" />
          </div>
        )}

        {mode === "email" && (
          <div className="space-y-4">
            <Field label="Email address" htmlFor="qr-email-to">
              <input
                id="qr-email-to"
                type="email"
                value={emailTo}
                onChange={(event) => setEmailTo(event.target.value)}
                placeholder="name@example.com"
                className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </Field>
            <Field label="Subject (optional)" htmlFor="qr-email-subject">
              <input
                id="qr-email-subject"
                type="text"
                value={emailSubject}
                onChange={(event) => setEmailSubject(event.target.value)}
                placeholder="Inquiry about seminar"
                className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </Field>
            <Field label="Message (optional)" htmlFor="qr-email-body">
              <textarea
                id="qr-email-body"
                rows={3}
                value={emailBody}
                onChange={(event) => setEmailBody(event.target.value)}
                placeholder="Hello…"
                className="w-full rounded-xl border border-line-strong bg-paper px-3.5 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              />
            </Field>
          </div>
        )}

        {mode === "phone" && (
          <Field label="Phone number" htmlFor="qr-phone" hint="Include country code if calling internationally, e.g. +880 1XXX-XXXXXX.">
            <input
              id="qr-phone"
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+880 1700-000000"
              className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            />
          </Field>
        )}

        {warning && (
          <Alert tone="warning" title="Check this link before sharing">
            {warning}
          </Alert>
        )}

        {qrResult.error && (
          <Alert tone="error" title="Could not generate QR code">
            {qrResult.error}
          </Alert>
        )}

        <Divider />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Error correction" hint="Higher levels survive scratches or logos better, but make the pattern denser.">
            <Segmented
              ariaLabel="Error correction level"
              size="sm"
              value={ecc}
              onChange={setEcc}
              options={ECC_OPTIONS}
            />
          </Field>

          <Field label={`Quiet zone margin: ${marginPct}%`} htmlFor="qr-margin">
            <input
              id="qr-margin"
              type="range"
              min={0}
              max={20}
              step={1}
              value={marginPct}
              onChange={(event) => setMarginPct(Number(event.target.value))}
              className="mt-2 w-full accent-brand"
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Pattern colour" htmlFor="qr-color">
            <div className="flex items-center gap-2">
              <input
                id="qr-color"
                type="color"
                value={color}
                onChange={(event) => setColor(event.target.value)}
                className="h-10 w-12 cursor-pointer rounded-lg border border-line-strong bg-paper p-1"
              />
              <span className="font-mono text-xs uppercase text-ink-soft">{color}</span>
            </div>
          </Field>

          <Field label="Background colour" htmlFor="qr-bg">
            <div className="flex items-center gap-2">
              <input
                id="qr-bg"
                type="color"
                value={background}
                disabled={transparent}
                onChange={(event) => setBackground(event.target.value)}
                className="h-10 w-12 cursor-pointer rounded-lg border border-line-strong bg-paper p-1 disabled:opacity-40"
              />
              <span className="font-mono text-xs uppercase text-ink-soft">{transparent ? "None" : background}</span>
            </div>
          </Field>

          <Field label="Export PNG size" htmlFor="qr-size">
            <select
              id="qr-size"
              value={exportSize}
              onChange={(event) => setExportSize(Number(event.target.value))}
              className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            >
              {SIZES.map((size) => (
                <option key={size} value={size}>
                  {size} × {size} px
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Toggle
          id="qr-transparent"
          checked={transparent}
          onChange={setTransparent}
          label="Transparent background (for placing over designs)"
        />
      </div>

      <aside className="space-y-4">
        <div className="rounded-2xl border border-line bg-card p-5 shadow-soft">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Preview</p>
            {qrResult.matrix && (
              <span className="text-xs tabular-nums text-ink-faint">
                {qrResult.matrix.size} × {qrResult.matrix.size} modules
              </span>
            )}
          </div>
          <div
            className="flex aspect-square items-center justify-center rounded-xl border border-line p-4"
            style={{
              backgroundImage: transparent
                ? "linear-gradient(45deg, #e5e7eb 25%, transparent 25%), linear-gradient(-45deg, #e5e7eb 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e5e7eb 75%), linear-gradient(-45deg, transparent 75%, #e5e7eb 75%)"
                : undefined,
              backgroundSize: transparent ? "16px 16px" : undefined,
              backgroundPosition: transparent ? "0 0, 0 8px, 8px -8px, -8px 0" : undefined,
              backgroundColor: transparent ? "#ffffff" : background,
            }}
          >
            {qrResult.matrix ? (
              <canvas
                ref={canvasRef}
                aria-label="QR code preview"
                className="h-full max-h-[280px] w-full max-w-[280px] object-contain"
              />
            ) : (
              <p className="px-4 text-center text-sm text-ink-faint">Enter content to preview the QR code.</p>
            )}
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            <Button icon="download" onClick={handleDownloadPng} disabled={!qrResult.matrix}>
              Download PNG ({exportSize} px)
            </Button>
            <Button variant="secondary" icon="download" onClick={handleDownloadSvg} disabled={!qrResult.matrix}>
              Download SVG (vector)
            </Button>
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-card p-4 shadow-soft">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Encoded content</p>
            <button
              type="button"
              onClick={handleCopy}
              disabled={!payload}
              className="text-xs font-semibold text-brand hover:underline disabled:opacity-40"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="max-h-28 overflow-auto break-all rounded-lg bg-paper p-2.5 font-mono text-xs text-ink-soft">
            {payload || "—"}
          </p>
        </div>
      </aside>
    </div>
  );
}
