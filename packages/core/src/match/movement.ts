import { fillGaps, round } from '../video/signal';
import { applyHomography, type Mat3, type Point } from './geometry';
import type { CourtDefinition, MatchPlayerTrack, MatchSettings } from './schemas';

/**
 * Player movement on the court (P25): foot points become court metres through the homography, short gaps
 * are bridged, the path is smoothed (raw detector jitter would add metres that were never run), and
 * distance, speed, high-intensity distance, a time-on-court heatmap and coverage of the player's half follow.
 */

export interface Heatmap {
  cellM: number;
  cols: number;
  rows: number;
  /** Court x and y of the grid's first cell corner (the court outline grown by the margin). */
  originX: number;
  originY: number;
  /** Seconds spent in each cell, row by row from the near end. */
  seconds: number[];
}

export interface MovementStats {
  trackedS: number;
  distanceM: number;
  highIntensityM: number;
  avgSpeedMs: number;
  maxSpeedMs: number;
  coveragePct: number;
  /** Which half the player spent most time in. */
  half: 'near' | 'far';
  heatmap: Heatmap;
  /** Down-sampled path for drawing: [seconds, x, y]. */
  path: [number, number, number][];
}

type Options = MatchSettings['players'] & { fps: number; courtMarginM: number };

/** Court position per clip frame (null where the player was not seen). */
export function courtTrack(
  track: MatchPlayerTrack,
  frameCount: number,
  imageToCourt: Mat3,
): (Point | null)[] {
  const out: (Point | null)[] = new Array(frameCount).fill(null);
  track.samples.forEach((s, i) => {
    if (s) out[track.start + i] = applyHomography(imageToCourt, [s[0], s[1]]);
  });
  return out;
}

/**
 * Bridges gaps up to `maxGap` frames, then fits a quadratic to the `window` frames around each point and
 * keeps its value there (Savitzky–Golay, tolerating gaps). A moving average of the same length removes the
 * jitter as well but also cuts the corners of real footwork: on side-to-side shuffles it lost about a tenth
 * of the distance, where the quadratic fit loses under one percent.
 */
export function smoothTrack(
  points: readonly (Point | null)[],
  maxGap: number,
  window: number,
): (Point | null)[] {
  const xs = fillGaps(
    points.map((p) => p?.[0] ?? null),
    maxGap,
  );
  const ys = fillGaps(
    points.map((p) => p?.[1] ?? null),
    maxGap,
  );
  const half = Math.max(0, Math.floor(window / 2));
  return xs.map((x, i) => {
    const y = ys[i];
    if (x === null || y === null || y === undefined) return null;
    // Normal equations of the least-squares quadratic in k = frame offset; only its value at k = 0 is kept.
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    const bx: [number, number, number] = [0, 0, 0];
    const by: [number, number, number] = [0, 0, 0];
    for (let k = -half; k <= half; k++) {
      const a = xs[i + k];
      const b = ys[i + k];
      if (a === null || a === undefined || b === null || b === undefined) continue;
      const k2 = k * k;
      s0 += 1;
      s1 += k;
      s2 += k2;
      s3 += k2 * k;
      s4 += k2 * k2;
      bx[0] += a;
      bx[1] += a * k;
      bx[2] += a * k2;
      by[0] += b;
      by[1] += b * k;
      by[2] += b * k2;
    }
    const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s3 * s2) + s2 * (s1 * s3 - s2 * s2);
    // Fewer than three points around this one: nothing to fit, keep it as it is.
    if (Math.abs(det) < 1e-9) return [x, y] as Point;
    const at0 = (v: [number, number, number]) =>
      (v[0] * (s2 * s4 - s3 * s3) - s1 * (v[1] * s4 - s3 * v[2]) + s2 * (v[1] * s3 - s2 * v[2])) / det;
    return [at0(bx), at0(by)] as Point;
  });
}

const quantile = (values: number[], q: number) => {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]!;
};

export function movementStats(
  smoothed: readonly (Point | null)[],
  court: Pick<CourtDefinition, 'width' | 'length'>,
  o: Options,
): MovementStats {
  const dt = 1 / o.fps;
  let distanceM = 0;
  let highIntensityM = 0;
  const speeds: number[] = [];
  let tracked = 0;
  let nearFrames = 0;
  const margin = o.courtMarginM;
  const cell = o.heatmapCellM;
  const cols = Math.max(1, Math.ceil((court.width + 2 * margin) / cell));
  const rows = Math.max(1, Math.ceil((court.length + 2 * margin) / cell));
  const seconds = new Array<number>(cols * rows).fill(0);
  const path: [number, number, number][] = [];
  const pathEvery = Math.max(1, Math.ceil(smoothed.filter(Boolean).length / 400));
  let seen = 0;

  smoothed.forEach((p, i) => {
    if (!p) return;
    tracked += 1;
    if (p[1] < court.length / 2) nearFrames += 1;
    const c = Math.floor((p[0] + margin) / cell);
    const r = Math.floor((p[1] + margin) / cell);
    if (c >= 0 && c < cols && r >= 0 && r < rows) seconds[r * cols + c] = seconds[r * cols + c]! + dt;
    if (seen++ % pathEvery === 0) path.push([round(i * dt, 2), round(p[0], 2), round(p[1], 2)]);
    const next = smoothed[i + 1];
    if (!next) return;
    const step = Math.hypot(next[0] - p[0], next[1] - p[1]);
    const speed = step / dt;
    if (speed > o.maxSpeedMs) return;
    distanceM += step;
    speeds.push(speed);
    if (speed >= o.sprintSpeedMs) highIntensityM += step;
  });

  const half: 'near' | 'far' = nearFrames * 2 >= tracked ? 'near' : 'far';
  const minDwell = o.coverageMinDwellS;
  let halfCells = 0;
  let visited = 0;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = -margin + (c + 0.5) * cell;
      const y = -margin + (r + 0.5) * cell;
      if (x < 0 || x > court.width || y < 0 || y > court.length) continue;
      if (y < court.length / 2 !== (half === 'near')) continue;
      halfCells += 1;
      if (seconds[r * cols + c]! >= minDwell && seconds[r * cols + c]! > 0) visited += 1;
    }
  const trackedS = tracked * dt;
  return {
    trackedS: round(trackedS, 1),
    distanceM: round(distanceM, 1),
    highIntensityM: round(highIntensityM, 1),
    avgSpeedMs: round(trackedS ? distanceM / trackedS : 0, 2),
    maxSpeedMs: round(quantile(speeds, 0.98), 2),
    coveragePct: round(halfCells ? (100 * visited) / halfCells : 0, 1),
    half,
    heatmap: {
      cellM: cell,
      cols,
      rows,
      originX: -margin,
      originY: -margin,
      seconds: seconds.map((s) => round(s, 2)),
    },
    path,
  };
}
