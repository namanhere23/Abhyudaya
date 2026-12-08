import { assertFrameRate, fillGaps, round } from './signal';

/**
 * Repetition counting from a joint angle (FR-VID-03), e.g. the elbow in a push-up or the hip in a sit-up.
 * A hysteresis state machine: a rep starts when the angle leaves the top (above `high`), must reach the
 * bottom (below `low`) and ends when it is back above `high`. Going down without reaching the bottom is a
 * partial rep; a rep faster than `minRepMs` is flagged as invalid (usually a tracking jump).
 */

export interface RepThresholds {
  /** Degrees: the bottom of a full rep. */
  low: number;
  /** Degrees: the top, where each rep starts and ends. */
  high: number;
  /** A dip this far below `high` starts a rep attempt; smaller wobbles are ignored. Default 15. */
  startMargin?: number;
  minRepMs: number;
}

export interface Rep {
  startFrame: number;
  bottomFrame: number;
  endFrame: number;
  minAngle: number;
  durationMs: number;
  status: 'valid' | 'partial' | 'too_fast';
}

export interface RepAnalysis {
  /** Valid reps only: the count that becomes the result. */
  count: number;
  reps: Rep[];
  partial: number;
  invalid: number;
}

export function countReps(
  angles: readonly (number | null)[],
  o: RepThresholds & { fps: number; minFps: number },
): RepAnalysis {
  assertFrameRate('reps', o.fps, o.minFps);
  const a = fillGaps(angles, Math.round(o.fps / 10));
  const startBelow = o.high - (o.startMargin ?? 15);
  const reps: Rep[] = [];
  let state: 'top' | 'descending' = 'top';
  let armed = false; // the athlete must be seen at the top before the first rep
  let start = 0;
  let bottom = 0;
  let reached = false;
  for (let i = 0; i < a.length; i++) {
    const v = a[i];
    if (v === null || v === undefined) {
      // A long occlusion splits attempts; require a fresh top position after it.
      state = 'top';
      armed = false;
      continue;
    }
    if (state === 'top') {
      if (v >= o.high) {
        armed = true;
        start = i;
      } else if (armed && v < startBelow) {
        state = 'descending';
        bottom = i;
        reached = v <= o.low;
      }
      continue;
    }
    if (v < a[bottom]!) bottom = i;
    if (v <= o.low) reached = true;
    if (v >= o.high) {
      const durationMs = ((i - start) / o.fps) * 1000;
      reps.push({
        startFrame: start,
        bottomFrame: bottom,
        endFrame: i,
        minAngle: round(a[bottom]!, 1),
        durationMs: round(durationMs, 0),
        status: !reached ? 'partial' : durationMs < o.minRepMs ? 'too_fast' : 'valid',
      });
      state = 'top';
      start = i;
    }
  }
  const count = reps.filter((r) => r.status === 'valid').length;
  return {
    count,
    reps,
    partial: reps.filter((r) => r.status === 'partial').length,
    invalid: reps.filter((r) => r.status === 'too_fast').length,
  };
}

/** The angle at joint B, in degrees, from three 2-D points (A–B–C), e.g. shoulder–elbow–wrist. */
export function jointAngle(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
) {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const n = Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y);
  if (!n) return null;
  const cos = Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / n));
  return (Math.acos(cos) * 180) / Math.PI;
}
