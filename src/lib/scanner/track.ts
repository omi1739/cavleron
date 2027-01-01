/**
 * Temporal stabiliser for the live page outline.
 *
 * A single noisy viewfinder frame can produce a false or slightly different
 * quadrilateral (a desk seam, a shadow, an autofocus blur). Showing every raw
 * result makes the outline flicker and hallucinate, so an outline is only
 * confirmed after matching detections on consecutive frames, and switching to
 * a clearly different outline needs a few frames in a row as well. A confirmed
 * outline is held across brief misses so the viewfinder stays calm.
 *
 * Kept pure so the behaviour is unit-tested without a camera.
 */
import { QUAD_CORNER_KEYS, type Quad } from "./math";

export interface QuadTrackerOptions {
  /** Max corner distance (normalised) for two detections to count as the same outline. */
  agreeTolerance?: number;
  /** Consecutive agreeing detections before the first outline is confirmed. */
  confirmFrames?: number;
  /** Consecutive agreeing detections before switching to a new outline while one is shown. */
  switchFrames?: number;
  /** Misses tolerated before a confirmed outline is dropped. */
  holdMisses?: number;
}

export interface QuadTrackerState {
  /** Outline currently confirmed for display, if any. */
  confirmed: Quad | null;
  /** New outline waiting for confirmation. */
  pending: Quad | null;
  pendingCount: number;
  misses: number;
}

export interface QuadTrackerResult {
  state: QuadTrackerState;
  /** Outline to display (never a borderline single-frame candidate). */
  confirmed: Quad | null;
  /** True when a detection matched or replaced the confirmed outline this frame. */
  accepted: boolean;
  /** True when the confirmed outline jumped to a different task this frame. */
  jumped: boolean;
}

export const EMPTY_QUAD_TRACKER: QuadTrackerState = {
  confirmed: null,
  pending: null,
  pendingCount: 0,
  misses: 0,
};

/** True when every corresponding corner of two outlines is within `tolerance`. */
export function quadsAgree(a: Quad, b: Quad, tolerance: number): boolean {
  return QUAD_CORNER_KEYS.every(
    (key) => Math.hypot(a[key].x - b[key].x, a[key].y - b[key].y) <= tolerance,
  );
}

/**
 * Feed one detection result (or `null` when the frame found nothing) into the
 * tracker and get the outline that should be shown to the user.
 */
export function advanceQuadTracker(
  previous: QuadTrackerState,
  detection: Quad | null,
  options: QuadTrackerOptions = {},
): QuadTrackerResult {
  const agreeTolerance = Math.max(0, options.agreeTolerance ?? 0.045);
  const confirmFrames = Math.max(1, Math.round(options.confirmFrames ?? 2));
  const switchFrames = Math.max(1, Math.round(options.switchFrames ?? 3));
  const holdMisses = Math.max(0, Math.round(options.holdMisses ?? 3));

  if (!detection) {
    const misses = previous.misses + 1;
    if (previous.confirmed && misses <= holdMisses) {
      return {
        state: { ...previous, pending: null, pendingCount: 0, misses },
        confirmed: previous.confirmed,
        accepted: false,
        jumped: false,
      };
    }
    return {
      state: { ...EMPTY_QUAD_TRACKER },
      confirmed: null,
      accepted: false,
      jumped: false,
    };
  }

  // Still the same page: follow it immediately so the outline tracks smoothly.
  if (previous.confirmed && quadsAgree(previous.confirmed, detection, agreeTolerance)) {
    return {
      state: { confirmed: detection, pending: null, pendingCount: 0, misses: 0 },
      confirmed: detection,
      accepted: true,
      jumped: false,
    };
  }

  // A new outline needs matching detections on consecutive frames.
  const matchesPending = Boolean(
    previous.pending && quadsAgree(previous.pending, detection, agreeTolerance),
  );
  const pending = detection;
  const pendingCount = matchesPending ? previous.pendingCount + 1 : 1;
  const needed = previous.confirmed ? switchFrames : confirmFrames;

  if (pendingCount >= needed) {
    return {
      state: { confirmed: detection, pending: null, pendingCount: 0, misses: 0 },
      confirmed: detection,
      accepted: true,
      jumped: Boolean(previous.confirmed),
    };
  }

  return {
    state: { confirmed: previous.confirmed, pending, pendingCount, misses: 0 },
    confirmed: previous.confirmed,
    accepted: false,
    jumped: false,
  };
}
