import { describe, expect, it } from "vitest";
import { EMPTY_QUAD_TRACKER, advanceQuadTracker, quadsAgree } from "./track";
import type { Quad } from "./math";

function makeQuad(x: number, y: number, width = 0.6, height = 0.7): Quad {
  return {
    topLeft: { x, y },
    topRight: { x: x + width, y },
    bottomRight: { x: x + width, y: y + height },
    bottomLeft: { x, y: y + height },
  };
}

function shift(quad: Quad, dx: number, dy = 0): Quad {
  return {
    topLeft: { x: quad.topLeft.x + dx, y: quad.topLeft.y + dy },
    topRight: { x: quad.topRight.x + dx, y: quad.topRight.y + dy },
    bottomRight: { x: quad.bottomRight.x + dx, y: quad.bottomRight.y + dy },
    bottomLeft: { x: quad.bottomLeft.x + dx, y: quad.bottomLeft.y + dy },
  };
}

describe("quadsAgree", () => {
  it("matches identical and slightly jittered outlines within tolerance", () => {
    const page = makeQuad(0.15, 0.1);
    expect(quadsAgree(page, page, 0.04)).toBe(true);
    expect(quadsAgree(page, shift(page, 0.02, -0.01), 0.04)).toBe(true);
    expect(quadsAgree(page, shift(page, 0.06), 0.04)).toBe(false);
  });
});

describe("advanceQuadTracker", () => {
  it("never shows a single-frame detection before it is confirmed", () => {
    const page = makeQuad(0.1, 0.1);
    const first = advanceQuadTracker(EMPTY_QUAD_TRACKER, page);
    expect(first.confirmed).toBeNull();
    expect(first.accepted).toBe(false);
    expect(first.state.pendingCount).toBe(1);

    const second = advanceQuadTracker(first.state, page);
    expect(second.confirmed).toEqual(page);
    expect(second.accepted).toBe(true);
    expect(second.jumped).toBe(false);
  });

  it("ignores a one-frame hallucination while holding a confirmed page", () => {
    const page = makeQuad(0.15, 0.1);
    let state = EMPTY_QUAD_TRACKER;
    state = advanceQuadTracker(state, page).state;
    state = advanceQuadTracker(state, page).state;

    const ghost = makeQuad(0.55, 0.5, 0.2, 0.2);
    const glitch = advanceQuadTracker(state, ghost);
    expect(glitch.confirmed).toEqual(page);
    expect(glitch.accepted).toBe(false);

    // The very next frame is the real page again — no flicker to the ghost.
    const back = advanceQuadTracker(glitch.state, page);
    expect(back.confirmed).toEqual(page);
    expect(back.accepted).toBe(true);
  });

  it("switches to a different page only after several agreeing frames", () => {
    const firstPage = makeQuad(0.1, 0.1, 0.35, 0.4);
    const secondPage = makeQuad(0.35, 0.35, 0.5, 0.5);
    let state = EMPTY_QUAD_TRACKER;
    state = advanceQuadTracker(state, firstPage).state;
    state = advanceQuadTracker(state, firstPage).state;

    const switch1 = advanceQuadTracker(state, secondPage);
    expect(switch1.confirmed).toEqual(firstPage);
    expect(switch1.jumped).toBe(false);

    const switch2 = advanceQuadTracker(switch1.state, secondPage);
    expect(switch2.confirmed).toEqual(firstPage);

    const switch3 = advanceQuadTracker(switch2.state, secondPage);
    expect(switch3.confirmed).toEqual(secondPage);
    expect(switch3.jumped).toBe(true);
  });

  it("holds the outline over brief misses and drops it after too many", () => {
    const page = makeQuad(0.2, 0.15);
    let state = EMPTY_QUAD_TRACKER;
    state = advanceQuadTracker(state, page).state;
    state = advanceQuadTracker(state, page).state;

    const miss1 = advanceQuadTracker(state, null);
    expect(miss1.confirmed).toEqual(page);
    const miss2 = advanceQuadTracker(miss1.state, null);
    expect(miss2.confirmed).toEqual(page);
    const miss3 = advanceQuadTracker(miss2.state, null);
    expect(miss3.confirmed).toEqual(page);
    expect(miss3.state.misses).toBe(3);

    const miss4 = advanceQuadTracker(miss3.state, null);
    expect(miss4.confirmed).toBeNull();
    expect(miss4.state).toEqual(EMPTY_QUAD_TRACKER);
  });

  it("resets a pending candidate when a frame misses, so scattered noise cannot confirm", () => {
    const page = makeQuad(0.1, 0.1);
    const ghost = makeQuad(0.5, 0.5, 0.2, 0.2);
    let state = EMPTY_QUAD_TRACKER;

    const ghost1 = advanceQuadTracker(state, ghost);
    expect(ghost1.confirmed).toBeNull();
    const miss = advanceQuadTracker(ghost1.state, null);
    expect(miss.state.pending).toBeNull();
    const ghost2 = advanceQuadTracker(miss.state, ghost);
    expect(ghost2.confirmed).toBeNull();
    expect(ghost2.state.pendingCount).toBe(1);

    // Meanwhile a real page still confirms on its own second frame.
    const page1 = advanceQuadTracker(ghost2.state, page);
    const page2 = advanceQuadTracker(page1.state, page);
    expect(page2.confirmed).toEqual(page);
  });
});
