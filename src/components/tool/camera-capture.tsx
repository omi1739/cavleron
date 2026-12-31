"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button } from "@/components/ui";
import { Icon } from "@/components/icons";

export interface CameraCaptureProps {
  /** Called with a JPEG of the current frame when the user presses Capture. */
  onCapture: (blob: Blob, fileName: string, width: number, height: number) => void;
  onClose: () => void;
  /** True while the captured photo is being processed. */
  busy?: boolean;
  /** Label for the capture button, e.g. "Capture page". */
  captureLabel?: string;
}

type CameraState = "idle" | "starting" | "live";

export function describeCameraError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission was blocked. Allow camera access in your browser's site settings and try again, or add photos from your gallery instead.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found on this device. You can still add photos from your gallery.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The camera is busy or could not be started. Close the app using it and try again, or add photos from your gallery.";
  }
  if (name === "OverconstrainedError") {
    return "This camera does not support the requested resolution. Try again, or add photos from your gallery.";
  }
  if (name === "SecurityError") {
    return "The browser blocked camera access on this page. Camera access needs an https address (or localhost).";
  }
  return "The camera could not be started. Check your browser's camera permission and try again, or add photos from your gallery.";
}

/**
 * Camera capture for the scanner.
 *
 * The stream is only requested after the user presses "Start camera", never on
 * mount, and the microphone is never requested. The stream is stopped when the
 * panel closes or the component unmounts.
 */
export function CameraCapture({ onCapture, onClose, busy = false, captureLabel = "Capture page" }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CameraState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [facingNow, setFacingNow] = useState("environment");
  const [hasTorch, setHasTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setTorchOn(false);
    setHasTorch(false);
  }, []);

  const startCamera = useCallback(
    async (mode: "environment" | "user") => {
      setError(null);
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setError(
          "This browser does not offer camera access. You can still add photos from your gallery or use your phone's own camera app and add the picture here.",
        );
        setState("idle");
        return;
      }

      setState("starting");
      stopStream();
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          // Video only: the microphone is never requested.
          audio: false,
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        const track = stream.getVideoTracks()[0];
        const capabilities = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        setHasTorch(Boolean(capabilities?.torch));
        const settings = track?.getSettings?.() as { facingMode?: string } | undefined;
        setFacingNow(settings?.facingMode ?? mode);
        setState("live");
      } catch (err) {
        stopStream();
        setError(describeCameraError(err));
        setState("idle");
      }
    },
    [stopStream],
  );

  useEffect(() => stopStream, [stopStream]);

  const switchCamera = () => {
    const next = facing === "environment" ? "user" : "environment";
    setFacing(next);
    void startCamera(next);
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] } as unknown as MediaTrackConstraints);
      setTorchOn(next);
    } catch {
      setHasTorch(false);
      setError(
        "This camera does not let the page control its light. Use your phone's own camera app if you need the flash.",
      );
    }
  };

  const capture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setError("Your browser could not capture the camera frame. Please add a photo from your gallery instead.");
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("The photo could not be saved from the camera. Please try again.");
          return;
        }
        onCapture(blob, `scan-${Date.now()}.jpg`, canvas.width, canvas.height);
      },
      "image/jpeg",
      0.93,
    );
  };

  return (
    <section aria-label="Camera capture" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold tracking-[-0.01em] text-ink">Take a photo</h2>
          <p className="mt-1 max-w-lg text-xs leading-relaxed text-ink-faint">
            The camera is only switched on when you press Start camera, and it is switched off again as soon as you
            close this panel. The microphone is never requested. Nothing you capture leaves your device.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon="x"
          onClick={() => {
            stopStream();
            onClose();
          }}
        >
          Close camera
        </Button>
      </div>

      {error && (
        <Alert tone="warning" className="mt-4" title="Camera unavailable">
          {error}
        </Alert>
      )}

      <div className="relative mt-4 overflow-hidden rounded-2xl border border-line bg-ink">
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <video
          ref={videoRef}
          playsInline
          muted
          className={`block max-h-[60vh] w-full object-contain ${state === "live" ? "opacity-100" : "opacity-0"}`}
        />
        {state !== "live" && (
          <div className="absolute inset-0 grid place-items-center bg-ink/90 px-6 text-center">
            <div>
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-white/10 text-paper">
                <Icon name="eye" className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-paper">
                {state === "starting" ? "Starting the camera…" : "The camera is off"}
              </p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-paper/70">
                Your browser will ask for permission to use the camera. Choose the back camera for documents.
              </p>
              {state !== "starting" && (
                <Button className="mt-4" icon="play" onClick={() => void startCamera(facing)}>
                  Start camera
                </Button>
              )}
            </div>
          </div>
        )}
        {state === "live" && (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="absolute inset-[8%] rounded-lg border-2 border-white/70 shadow-[0_0_0_9999px_rgba(22,36,45,0.35)]" />
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <Button size="lg" icon="scan" onClick={capture} disabled={state !== "live" || busy}>
          {captureLabel}
        </Button>
        <Button variant="secondary" size="sm" icon="swap" onClick={switchCamera} disabled={state === "starting"}>
          {facingNow === "user" ? "Use back camera" : "Switch to front camera"}
        </Button>
        {hasTorch && (
          <Button
            variant={torchOn ? "outline" : "secondary"}
            size="sm"
            icon="sparkle"
            aria-pressed={torchOn}
            onClick={() => void toggleTorch()}
          >
            {torchOn ? "Light on" : "Light"}
          </Button>
        )}
        {state === "live" && (
          <Button
            variant="ghost"
            size="sm"
            icon="pause"
            onClick={() => {
              stopStream();
              setState("idle");
            }}
          >
            Stop camera
          </Button>
        )}
      </div>
    </section>
  );
}
