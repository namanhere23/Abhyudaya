import { fillGaps } from '../video/signal';
import { distance, type Point } from './geometry';
import type { MatchSettings } from './schemas';

/**
 * Ball or shuttle track in the image (P25). The detector proposes several small moving blobs per frame;
 * the track keeps the one that continues the current flight (constant-velocity prediction inside a gate that
 * widens while the ball is missed), drops isolated outliers and bridges short gaps. Sharp changes of
 * direction become events for the rally logic: hits, bounces or net contacts.
 */

export interface BallCandidate {
  x: number;
  y: number;
  score: number;
}

type BallOptions = MatchSettings['ball'] & { fps: number; diagonal: number };

export function pickBallTrack(
  candidates: readonly (readonly BallCandidate[])[],
  o: BallOptions,
): (Point | null)[] {
  const gate = o.gate * o.diagonal;
  const startMin = o.startMinStep * o.diagonal;
  const maxMiss = Math.max(1, Math.round(o.maxMissS * o.fps));
  const out: (Point | null)[] = new Array(candidates.length).fill(null);
  let last: Point | null = null;
  let vel: Point = [0, 0];
  let miss = 0;

  // A flight starts on three detections in a row that line up and move. A lone blob is usually noise,
  // and a white blob that barely moves (a shoe, a line a player uncovers) is not a ball in flight.
  const start = (t: number): { at: Point; vel: Point } | null => {
    let best: { at: Point; vel: Point; score: number } | null = null;
    for (const c of candidates[t] ?? [])
      for (const n of candidates[t + 1] ?? []) {
        const step = distance([c.x, c.y], [n.x, n.y]);
        if (step < startMin || step > 2 * gate) continue;
        const pred: Point = [2 * n.x - c.x, 2 * n.y - c.y];
        for (const a of candidates[t + 2] ?? []) {
          if (distance(pred, [a.x, a.y]) > gate) continue;
          const score = c.score + n.score + a.score;
          if (!best || score > best.score) best = { at: [c.x, c.y], vel: [n.x - c.x, n.y - c.y], score };
        }
      }
    return best && { at: best.at, vel: best.vel };
  };

  candidates.forEach((cands, t) => {
    if (last) {
      const k = miss + 1;
      const pred: Point = [last[0] + vel[0] * k, last[1] + vel[1] * k];
      const radius = gate * (1 + miss);
      let best: BallCandidate | null = null;
      let bestD = radius;
      for (const c of cands) {
        const d = distance(pred, [c.x, c.y]);
        if (d <= bestD) {
          bestD = d;
          best = c;
        }
      }
      if (best) {
        const p: Point = [best.x, best.y];
        vel = [(p[0] - last[0]) / k, (p[1] - last[1]) / k];
        last = p;
        miss = 0;
        out[t] = p;
        return;
      }
      miss += 1;
      if (miss > maxMiss) last = null;
      return;
    }
    if (!cands.length) return;
    const s = start(t);
    if (s) {
      last = s.at;
      vel = s.vel;
      miss = 0;
      out[t] = last;
    }
  });
  return out;
}

/**
 * Drops points that disagree with their neighbours, keeps only stretches that move like a ball in flight
 * (see `keepFlights`) and bridges gaps up to `maxGapS`.
 */
export function cleanBallTrack(points: readonly (Point | null)[], o: BallOptions): (Point | null)[] {
  const maxGap = Math.max(1, Math.round(o.maxGapS * o.fps));
  const limit = o.outlier * o.diagonal;
  const kept = points.map((p, i) => {
    if (!p) return null;
    let before: [number, Point] | null = null;
    let after: [number, Point] | null = null;
    for (let k = i - 1; k >= Math.max(0, i - maxGap - 1); k--)
      if (points[k]) {
        before = [k, points[k]!];
        break;
      }
    for (let k = i + 1; k <= Math.min(points.length - 1, i + maxGap + 1); k++)
      if (points[k]) {
        after = [k, points[k]!];
        break;
      }
    if (!before && !after) return null;
    // A spurious blob jumps away from both neighbours while they agree with each other. A real hit stays
    // close to both: the ball leaves the racket from where it arrived.
    if (
      before &&
      after &&
      distance(p, before[1]) > limit * (i - before[0]) &&
      distance(p, after[1]) > limit * (after[0] - i) &&
      distance(before[1], after[1]) <= limit * (after[0] - before[0])
    )
      return null;
    return p;
  });
  const flights = keepFlights(kept, o);
  const xs = fillGaps(
    flights.map((p) => p?.[0] ?? null),
    maxGap,
  );
  const ys = fillGaps(
    flights.map((p) => p?.[1] ?? null),
    maxGap,
  );
  return xs.map((x, i) => (x === null || ys[i] === null ? null : ([x, ys[i]!] as Point)));
}

type At = readonly [frame: number, point: Point];

/**
 * Change of on-screen velocity at `b` (pixels per frame) between its neighbours `a` and `c`. It is not divided
 * by the gap: a blob several frames away may be anywhere, so it must still continue the flight closely.
 */
function kick([fa, pa]: At, [fb, pb]: At, [fc, pc]: At): number {
  const v1x = (pb[0] - pa[0]) / (fb - fa);
  const v1y = (pb[1] - pa[1]) / (fb - fa);
  const v2x = (pc[0] - pb[0]) / (fc - fb);
  const v2y = (pc[1] - pb[1]) / (fc - fb);
  return Math.hypot(v2x - v1x, v2y - v1y);
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)]! : 0;
};

/**
 * Keeps the stretches of a track that move like a ball in flight (P25). In flight the on-screen velocity
 * changes little from one frame to the next; a hit or a bounce changes it sharply at one or two points, and a
 * hard smash slows down sharply for a few frames. A chain of random blobs (players moving between rallies,
 * the crowd) changes it wildly at nearly every point. So: runs of `erraticRunPoints` or more erratic points
 * are cut out, erratic points at the ends of what remains are trimmed, and stretches with fewer than
 * `minFlightPoints` points (any three blobs make some curve) or erratic on the whole are dropped.
 */
export function keepFlights(points: readonly (Point | null)[], o: BallOptions): (Point | null)[] {
  const limit = o.flightMaxKick * o.diagonal;
  const maxGap = Math.max(1, Math.round(o.maxGapS * o.fps));
  const out: (Point | null)[] = new Array(points.length).fill(null);
  const seen: At[] = points.flatMap((p, f) => (p ? [[f, p] as At] : []));
  // Detections further apart than a bridgeable gap belong to different stretches.
  const segments: At[][] = [];
  for (const d of seen) {
    const last = segments[segments.length - 1];
    if (last && d[0] - last[last.length - 1]![0] <= maxGap + 1) last.push(d);
    else segments.push([d]);
  }
  for (const seg of segments) {
    const erratic = seg.map(
      (d, i) => i > 0 && i < seg.length - 1 && kick(seg[i - 1]!, d, seg[i + 1]!) > limit,
    );
    const pieces: At[][] = [[]];
    for (let i = 0; i < seg.length; i++) {
      let run = 0;
      while (erratic[i + run]) run += 1;
      if (run >= o.erraticRunPoints) {
        pieces.push([]);
        i += run - 1;
        continue;
      }
      pieces[pieces.length - 1]!.push(seg[i]!);
    }
    for (const piece of pieces) {
      while (piece.length >= 3 && kick(piece[0]!, piece[1]!, piece[2]!) > limit) piece.shift();
      while (
        piece.length >= 3 &&
        kick(piece[piece.length - 3]!, piece[piece.length - 2]!, piece[piece.length - 1]!) > limit
      )
        piece.pop();
      if (piece.length < o.minFlightPoints) continue;
      const changes = piece.slice(1, -1).map((d, i) => kick(piece[i]!, d, piece[i + 2]!));
      if (median(changes) > limit) continue;
      for (const [f, p] of piece) out[f] = p;
    }
  }
  return out;
}

export type BallEventKind = 'turn' | 'appear' | 'vanish' | 'stop';

export interface BallEvent {
  frame: number;
  kind: BallEventKind;
  /** Change of direction in degrees (turns). */
  angle?: number;
}

/** Runs of consecutive frames with a ball point. */
export function ballRuns(points: readonly (Point | null)[]): [number, number][] {
  const runs: [number, number][] = [];
  let from = -1;
  points.forEach((p, i) => {
    if (p && from < 0) from = i;
    if (!p && from >= 0) {
      runs.push([from, i - 1]);
      from = -1;
    }
  });
  if (from >= 0) runs.push([from, points.length - 1]);
  return runs;
}

export function ballEvents(points: readonly (Point | null)[], o: BallOptions): BallEvent[] {
  const w = o.turnWindow;
  const minStep = o.turnMinStep * o.diagonal * w;
  const minKick = o.turnMinKick * o.diagonal;
  const stopStep = o.stopStep * o.diagonal;
  const stopFrames = Math.max(2, Math.round(o.stopS * o.fps));
  const events: BallEvent[] = [];
  for (const [a, b] of ballRuns(points)) {
    if (a > 0) events.push({ frame: a, kind: 'appear' });
    const turns: { frame: number; angle: number; kick: number }[] = [];
    for (let i = a + w; i <= b - w; i++) {
      const p = points[i]!;
      const pin = points[i - w]!;
      const pout = points[i + w]!;
      const vin: Point = [p[0] - pin[0], p[1] - pin[1]];
      const vout: Point = [pout[0] - p[0], pout[1] - p[1]];
      const lin = Math.hypot(vin[0], vin[1]);
      const lout = Math.hypot(vout[0], vout[1]);
      if (Math.max(lin, lout) < minStep || Math.min(lin, lout) < minStep / 4) continue;
      const kick = Math.hypot(vout[0] - vin[0], vout[1] - vin[1]);
      if (kick < minKick) continue;
      const cos = (vin[0] * vout[0] + vin[1] * vout[1]) / (lin * lout);
      const angle = (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI;
      if (angle >= o.turnMinDeg) turns.push({ frame: i, angle, kick });
    }
    // One event per turn, at the frame of the strongest kick: the moment of contact. The sharpest angle
    // can fall a frame early, where the incoming ball has already slowed in the picture.
    for (const t of turns) {
      const near = turns.filter((u) => u !== t && Math.abs(u.frame - t.frame) <= w);
      if (near.some((u) => u.kick > t.kick || (u.kick === t.kick && u.frame < t.frame))) continue;
      events.push({ frame: t.frame, kind: 'turn', angle: Math.round(t.angle) });
    }
    // A ball that stops moving (a shuttle on the floor, a caught ball) ends its flight.
    let still = 0;
    for (let i = a + 1; i <= b; i++) {
      still = distance(points[i]!, points[i - 1]!) <= stopStep ? still + 1 : 0;
      if (still === stopFrames) {
        events.push({ frame: i - stopFrames, kind: 'stop' });
        break;
      }
    }
    if (b < points.length - 1) events.push({ frame: b, kind: 'vanish' });
  }
  return events.sort((x, y) => x.frame - y.frame);
}
