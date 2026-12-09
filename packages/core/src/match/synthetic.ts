import { GRAVITY } from '../video/jump';
import { project, type Camera, type Vec3 } from './camera';
import type { Mat3, Point } from './geometry';
import type { CourtDefinition, MatchObservations, MatchPlayerTrack } from './schemas';

/**
 * Synthetic cameras and rallies for tests and demonstrations (P25). Nothing here is real data: a camera is
 * placed by position and aim, players move on known paths and a ball flies known arcs, so every measured
 * number can be checked against the truth. Not exported from the package index.
 */

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => {
  const n = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/** A level camera at `centre` aimed at `target` (court metres, z up). */
export function cameraLookingAt(
  centre: Vec3,
  target: Vec3,
  f: number,
  width: number,
  height: number,
): Camera {
  const z = unit(sub(target, centre));
  const x = unit(cross(z, [0, 0, 1]));
  const y = cross(z, x);
  const r: Mat3 = [x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]];
  const t: Vec3 = [
    -(r[0] * centre[0] + r[1] * centre[1] + r[2] * centre[2]),
    -(r[3] * centre[0] + r[4] * centre[1] + r[5] * centre[2]),
    -(r[6] * centre[0] + r[7] * centre[1] + r[8] * centre[2]),
  ];
  return { f, cx: width / 2, cy: height / 2, r, t, centre };
}

/** Deterministic pseudo-random numbers in [0, 1) (mulberry32). */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SyntheticMatchOptions {
  court: CourtDefinition;
  camera: Camera;
  width: number;
  height: number;
  fps: number;
  rallies: number;
  shotsPerRally: number;
  flightS: number;
  restS: number;
  /** Shot numbers (0-based within a rally) played overhead, e.g. [2] makes the third shot a smash. */
  overhead: number[];
  /** Shot numbers played on the backhand side. */
  backhand: number[];
  noisePx: number;
  seed: number;
}

export interface SyntheticMatch {
  observations: MatchObservations;
  clicks: Record<string, Point>;
  /** The truth: per player, the court positions per frame. */
  truth: {
    positions: Record<string, (Point | null)[]>;
    hits: { frame: number; player: string; overhead: boolean }[];
  };
}

/**
 * Singles: P1 on the near side (team A), P2 on the far side (team B). Each rally starts with P1 serving;
 * the ball flies between the hitters' racket wrists and the last shot lands on the floor.
 */
export function syntheticMatch(o: SyntheticMatchOptions): SyntheticMatch {
  const rand = seeded(o.seed);
  const noise = () => (rand() * 2 - 1) * o.noisePx;
  const { court, camera, fps } = o;
  const net = court.length / 2;
  const home: Record<string, Point> = {
    P1: [court.width / 2, net / 2],
    P2: [court.width / 2, net + net / 2],
  };
  // Facing: the near player faces away from the camera, so their right is +x; the far player's right is −x.
  const rightDir: Record<string, number> = { P1: 1, P2: -1 };
  const restFrames = Math.round(o.restS * fps);
  const flightFrames = Math.round(o.flightS * fps);
  const rallyFrames = o.shotsPerRally * flightFrames;
  const frameCount = restFrames + o.rallies * (rallyFrames + restFrames) + 1;
  const ball: ([number, number] | null)[] = new Array(frameCount).fill(null);
  const positions: Record<string, (Point | null)[]> = { P1: [], P2: [] };
  const hits: SyntheticMatch['truth']['hits'] = [];
  const contact = new Map<number, { player: string; overhead: boolean; backhand: boolean }>();

  // Players drift sideways between shots: a smooth lateral sweep around their home position.
  const at = (key: string, frame: number): Point => {
    const h = home[key]!;
    const phase = (2 * Math.PI * frame) / (flightFrames * 2) + (key === 'P1' ? 0 : Math.PI / 2);
    return [h[0] + 1.2 * Math.sin(phase), h[1] + 0.6 * Math.sin(phase / 2)];
  };
  const wristAt = (key: string, frame: number, overhead: boolean, backhand: boolean): Vec3 => {
    const [x, y] = at(key, frame);
    const side = rightDir[key]! * (backhand ? -1 : 1);
    return overhead ? [x + 0.25 * rightDir[key]!, y, 2.4] : [x + 0.55 * side, y, 1.0];
  };

  for (let r = 0; r < o.rallies; r++) {
    const start = restFrames + r * (rallyFrames + restFrames);
    for (let k = 0; k < o.shotsPerRally; k++) {
      const hitter = k % 2 === 0 ? 'P1' : 'P2';
      const receiver = hitter === 'P1' ? 'P2' : 'P1';
      const f0 = start + k * flightFrames;
      const f1 = f0 + flightFrames;
      const overhead = o.overhead.includes(k);
      const backhand = o.backhand.includes(k);
      const p0 = wristAt(hitter, f0, overhead, backhand);
      contact.set(f0, { player: hitter, overhead, backhand });
      hits.push({ frame: f0, player: hitter, overhead });
      const last = k === o.shotsPerRally - 1;
      const nextOverhead = o.overhead.includes(k + 1);
      const nextBackhand = o.backhand.includes(k + 1);
      const p1: Vec3 = last
        ? [at(receiver, f1)[0] + 0.8, at(receiver, f1)[1] + (receiver === 'P2' ? 1.5 : -1.5), 0]
        : wristAt(receiver, f1, nextOverhead, nextBackhand);
      const T = (f1 - f0) / fps;
      const v0: Vec3 = [(p1[0] - p0[0]) / T, (p1[1] - p0[1]) / T, (p1[2] - p0[2]) / T + 0.5 * GRAVITY * T];
      for (let f = f0; f <= (last ? f1 : f1 - 1); f++) {
        const t = (f - f0) / fps;
        const p: Vec3 = [
          p0[0] + v0[0] * t,
          p0[1] + v0[1] * t,
          Math.max(0, p0[2] + v0[2] * t - 0.5 * GRAVITY * t * t),
        ];
        const q = project(camera, p);
        ball[f] = q ? [q[0] + noise(), q[1] + noise()] : null;
      }
    }
  }

  const players: MatchPlayerTrack[] = (['P1', 'P2'] as const).map((key) => {
    const samples: ([number, number, number] | null)[] = [];
    const pose: (number[] | null)[] = [];
    for (let f = 0; f < frameCount; f++) {
      const [x, y] = at(key, f);
      positions[key]!.push([x, y]);
      const foot = project(camera, [x, y, 0]);
      const head = project(camera, [x, y, 1.75]);
      if (!foot || !head) {
        samples.push(null);
        pose.push(null);
        continue;
      }
      samples.push([foot[0] + noise(), foot[1] + noise(), Math.abs(foot[1] - head[1])]);
      const c = contact.get(f);
      const hitHere = c?.player === key;
      const rd = rightDir[key]!;
      const pt = (p: Vec3) => project(camera, p)!;
      const nose = pt([x, y, 1.62]);
      const ls = pt([x - 0.2 * rd, y, 1.45]);
      const rs = pt([x + 0.2 * rd, y, 1.45]);
      const racket = hitHere ? wristAt(key, f, c.overhead, c.backhand) : ([x + 0.3 * rd, y, 0.95] as Vec3);
      const lw = pt([x - 0.3 * rd, y, 0.95]);
      const rw = pt(racket);
      pose.push([nose[0], nose[1], ls[0], ls[1], rs[0], rs[1], lw[0], lw[1], rw[0], rw[1]]);
    }
    return { key, team: key === 'P1' ? 'A' : 'B', hand: 'right', start: 0, samples, pose };
  });

  const clicks: Record<string, Point> = {};
  for (const id of court.calibration) {
    const k = court.keypoints[id]!;
    clicks[id] = project(camera, [k[0], k[1], 0])!;
  }
  return {
    observations: {
      fps,
      frameCount,
      width: o.width,
      height: o.height,
      modelVersion: 'synthetic-1',
      players,
      ball,
    },
    clicks,
    truth: { positions, hits },
  };
}
