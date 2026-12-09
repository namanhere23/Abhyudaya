import { GRAVITY } from '../video/jump';
import { round } from '../video/signal';
import { solveLinear, type Point } from './geometry';
import { norm3, project, rayAtHeight, rayNearVertical, rayThrough, type Camera, type Vec3 } from './camera';
import type { MatchSettings } from './schemas';

/**
 * One flight of the ball or shuttle in 3D from one camera (P25). A single pixel cannot say how far away the
 * ball is, but a whole flight can: every observation is a line of sight, and the ball must follow one path
 * under gravity (plus quadratic air drag for a shuttle, which slows sharply). The path is anchored where the
 * physics is known: near the hitter at a hitting height, on the floor at a bounce or landing. Parameters
 * are the position and velocity at the first observed frame, fitted by Levenberg–Marquardt to the pixels.
 */

export type FlightAnchor =
  { kind: 'player'; at: Point; heightM: number } | { kind: 'floor' } | { kind: 'free' };

export interface FlightInput {
  frames: readonly number[];
  points: readonly Point[];
  fps: number;
  start: FlightAnchor;
  end: FlightAnchor;
  /** Terminal velocity for quadratic drag (m/s); null for a drag-free ball. */
  terminalMs: number | null;
}

export interface FlightFit {
  ok: boolean;
  rmsPx: number;
  /** Speed at the first observed frame (just after the hit), km/h. */
  speedKmh: number;
  /** Angle of that velocity below the horizontal, degrees (negative when rising). */
  downDeg: number;
  maxHeightM: number;
  start: Vec3;
  end: Vec3;
  /** Position at every frame from the first to the last observation. */
  path: Vec3[];
}

type FlightOptions = Pick<MatchSettings['flight'], 'maxRmsPx' | 'priorPx' | 'hitSigmaM' | 'heightSigmaM'>;

const FLOOR_SIGMA_M = 0.05;
const MAX_HEIGHT_M = 30;
const MAX_SPEED_KMH = 600;

/** Positions at the given times (seconds from the first frame), integrating drag with RK4 when present. */
export function flightPositions(
  p0: Vec3,
  v0: Vec3,
  times: readonly number[],
  terminalMs: number | null,
): Vec3[] {
  if (!terminalMs)
    return times.map((t) => [
      p0[0] + v0[0] * t,
      p0[1] + v0[1] * t,
      p0[2] + v0[2] * t - 0.5 * GRAVITY * t * t,
    ]);
  const k = GRAVITY / (terminalMs * terminalMs);
  const acc = (v: Vec3): Vec3 => {
    const s = norm3(v);
    return [-k * s * v[0], -k * s * v[1], -GRAVITY - k * s * v[2]];
  };
  const out: Vec3[] = [];
  let p: Vec3 = p0;
  let v: Vec3 = v0;
  let now = 0;
  const maxStep = 1 / 240;
  for (const target of times) {
    while (now < target - 1e-12) {
      const h = Math.min(maxStep, target - now);
      const a1 = acc(v);
      const v2: Vec3 = [v[0] + (a1[0] * h) / 2, v[1] + (a1[1] * h) / 2, v[2] + (a1[2] * h) / 2];
      const a2 = acc(v2);
      const v3: Vec3 = [v[0] + (a2[0] * h) / 2, v[1] + (a2[1] * h) / 2, v[2] + (a2[2] * h) / 2];
      const a3 = acc(v3);
      const v4: Vec3 = [v[0] + a3[0] * h, v[1] + a3[1] * h, v[2] + a3[2] * h];
      const a4 = acc(v4);
      p = [
        p[0] + (h / 6) * (v[0] + 2 * v2[0] + 2 * v3[0] + v4[0]),
        p[1] + (h / 6) * (v[1] + 2 * v2[1] + 2 * v3[1] + v4[1]),
        p[2] + (h / 6) * (v[2] + 2 * v2[2] + 2 * v3[2] + v4[2]),
      ];
      v = [
        v[0] + (h / 6) * (a1[0] + 2 * a2[0] + 2 * a3[0] + a4[0]),
        v[1] + (h / 6) * (a1[1] + 2 * a2[1] + 2 * a3[1] + a4[1]),
        v[2] + (h / 6) * (a1[2] + 2 * a2[2] + 2 * a3[2] + a4[2]),
      ];
      now += h;
    }
    out.push(p);
  }
  return out;
}

function anchorPoint(cam: Camera, pixel: Point, anchor: FlightAnchor): Vec3 {
  const ray = rayThrough(cam, pixel);
  if (anchor.kind === 'player') {
    const near = rayNearVertical(ray, anchor.at);
    return [near[0], near[1], Math.max(0, near[2])];
  }
  const z = anchor.kind === 'floor' ? 0 : 1.5;
  const at = rayAtHeight(ray, z);
  if (at) return at;
  const d = ray.dir;
  return [ray.origin[0] + d[0] * 10, ray.origin[1] + d[1] * 10, Math.max(0, ray.origin[2] + d[2] * 10)];
}

export function fitFlight(cam: Camera, f: FlightInput, o: FlightOptions): FlightFit {
  const t0 = f.frames[0]!;
  const times = f.frames.map((fr) => (fr - t0) / f.fps);
  const tEnd = times[times.length - 1]!;
  const w = o.priorPx;

  const residuals = (x: readonly number[]): number[] => {
    const p0: Vec3 = [x[0]!, x[1]!, x[2]!];
    const v0: Vec3 = [x[3]!, x[4]!, x[5]!];
    const pos = flightPositions(p0, v0, times, f.terminalMs);
    const r: number[] = [];
    pos.forEach((p, j) => {
      const q = project(cam, p);
      const obs = f.points[j]!;
      if (q) r.push(q[0] - obs[0], q[1] - obs[1]);
      else r.push(1e3, 1e3);
    });
    const anchor = (a: FlightAnchor, p: Vec3) => {
      if (a.kind === 'player')
        r.push(
          ((p[0] - a.at[0]) / o.hitSigmaM) * w,
          ((p[1] - a.at[1]) / o.hitSigmaM) * w,
          ((p[2] - a.heightM) / o.heightSigmaM) * w,
        );
      else if (a.kind === 'floor') r.push((p[2] / FLOOR_SIGMA_M) * w);
    };
    anchor(f.start, pos[0]!);
    anchor(f.end, pos[pos.length - 1]!);
    for (const p of pos) r.push((Math.min(0, p[2]) / FLOOR_SIGMA_M) * w);
    return r;
  };

  const startP = anchorPoint(cam, f.points[0]!, f.start);
  const endP = anchorPoint(cam, f.points[f.points.length - 1]!, f.end);
  const T = Math.max(tEnd, 1 / f.fps);
  let x = [
    ...startP,
    (endP[0] - startP[0]) / T,
    (endP[1] - startP[1]) / T,
    (endP[2] - startP[2]) / T + 0.5 * GRAVITY * T,
  ];

  const sq = (r: number[]) => r.reduce((s, v) => s + v * v, 0);
  let r = residuals(x);
  let cost = sq(r);
  let mu = 1e-3;
  for (let iter = 0; iter < 80; iter++) {
    const jac: number[][] = [];
    for (let k = 0; k < 6; k++) {
      const h = 1e-5 * Math.max(1, Math.abs(x[k]!));
      const xh = [...x];
      xh[k] = xh[k]! + h;
      const rh = residuals(xh);
      jac.push(rh.map((v, i) => (v - r[i]!) / h));
    }
    const a = Array.from({ length: 6 }, (_, i) =>
      Array.from({ length: 6 }, (_, j) => jac[i]!.reduce((s, v, n) => s + v * jac[j]![n]!, 0)),
    );
    const g = Array.from({ length: 6 }, (_, i) => jac[i]!.reduce((s, v, n) => s + v * r[n]!, 0));
    let improved = false;
    while (mu < 1e10) {
      const damped = a.map((row, i) => row.map((v, j) => (i === j ? v + mu * (v + 1e-9) : v)));
      const step = solveLinear(
        damped,
        g.map((v) => -v),
      );
      if (!step) {
        mu *= 4;
        continue;
      }
      const next = x.map((v, i) => v + step[i]!);
      const rn = residuals(next);
      const cn = sq(rn);
      if (cn < cost) {
        const moved = Math.sqrt(step.reduce((s, v) => s + v * v, 0));
        x = next;
        r = rn;
        cost = cn;
        mu = Math.max(mu / 3, 1e-12);
        improved = moved > 1e-7;
        break;
      }
      mu *= 4;
    }
    if (!improved) break;
  }

  const p0: Vec3 = [x[0]!, x[1]!, x[2]!];
  const v0: Vec3 = [x[3]!, x[4]!, x[5]!];
  const frameTimes = Array.from({ length: f.frames[f.frames.length - 1]! - t0 + 1 }, (_, i) => i / f.fps);
  const path = flightPositions(p0, v0, frameTimes, f.terminalMs);
  const obs = r.slice(0, 2 * f.points.length);
  const rmsPx = Math.sqrt(sq(obs) / Math.max(1, f.points.length));
  const maxHeightM = Math.max(...path.map((p) => p[2]));
  const minHeight = Math.min(...path.map((p) => p[2]));
  const speedKmh = norm3(v0) * 3.6;
  const downDeg = (Math.atan2(-v0[2], Math.hypot(v0[0], v0[1])) * 180) / Math.PI;
  return {
    ok:
      rmsPx <= o.maxRmsPx &&
      minHeight >= -0.3 &&
      maxHeightM <= MAX_HEIGHT_M &&
      speedKmh <= MAX_SPEED_KMH &&
      Number.isFinite(rmsPx),
    rmsPx: round(rmsPx, 2),
    speedKmh: round(speedKmh, 1),
    downDeg: round(downDeg, 1),
    maxHeightM: round(maxHeightM, 2),
    start: path[0]!,
    end: path[path.length - 1]!,
    path: path.map((p) => [round(p[0], 2), round(p[1], 2), round(p[2], 2)] as Vec3),
  };
}
