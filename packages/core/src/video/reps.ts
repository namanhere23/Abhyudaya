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

/** One pass over a joint-angle stream. Time and frame number come from the caller. */
export class RepCounter {
  readonly analysis: RepAnalysis = { count: 0, reps: [], partial: 0, invalid: 0 };
  private armed = false;
  private descending = false;
  private start = 0;
  private startMs = 0;
  private bottom = 0;
  private minAngle = Infinity;

  constructor(
    private readonly thresholds: RepThresholds,
    private readonly fixedFps?: number,
  ) {}

  update(frame: number, ms: number, angle: number | null) {
    const { low, high, minRepMs, startMargin = 15 } = this.thresholds;
    if (angle === null) {
      this.armed = this.descending = false;
      return;
    }
    if (angle >= high) {
      if (this.descending) {
        // Frame-index subtraction preserves exact threshold durations for fixed-rate recordings.
        const duration =
          this.fixedFps === undefined ? ms - this.startMs : ((frame - this.start) / this.fixedFps) * 1000;
        const status = this.minAngle > low ? 'partial' : duration < minRepMs ? 'too_fast' : 'valid';
        this.analysis.reps.push({
          startFrame: this.start,
          bottomFrame: this.bottom,
          endFrame: frame,
          minAngle: round(this.minAngle, 1),
          durationMs: round(duration, 0),
          status,
        });
        if (status === 'valid') this.analysis.count++;
        else if (status === 'partial') this.analysis.partial++;
        else this.analysis.invalid++;
      }
      this.armed = true;
      this.descending = false;
      this.start = frame;
      this.startMs = ms;
      this.minAngle = Infinity;
    } else if (this.armed && (this.descending || angle < high - startMargin)) {
      this.descending = true;
      if (angle < this.minAngle) {
        this.minAngle = angle;
        this.bottom = frame;
      }
    }
  }
}

export function countReps(
  angles: readonly (number | null)[],
  o: RepThresholds & { fps: number; minFps: number },
): RepAnalysis {
  assertFrameRate('reps', o.fps, o.minFps);
  const counter = new RepCounter(o, o.fps);
  fillGaps(angles, Math.round(o.fps / 10)).forEach((angle, i) =>
    counter.update(i, (i * 1000) / o.fps, angle),
  );
  return counter.analysis;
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
