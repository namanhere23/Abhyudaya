import { assignWithin } from './assign';
import type { MatchSettings } from './schemas';

/**
 * Multi-person tracking by detection, in the manner of ByteTrack (P25): confident detections are matched to
 * predicted boxes first, then weak detections rescue tracks that would otherwise be lost (a player half
 * hidden by a partner). Matching is optimal by IoU (Hungarian). A constant-velocity alpha–beta filter
 * predicts each box. Tracks that stay unmatched for `maxLost` frames end; linking them into players happens
 * afterwards, with the whole clip in view.
 */

export type Box = readonly [number, number, number, number];

export interface Detection {
  box: Box;
  score: number;
}

export interface TrackedBox {
  id: number;
  box: Box;
  /** Index of the detection that updated the track in this frame. */
  detection: number;
}

interface TrackState {
  id: number;
  s: [number, number, number, number];
  v: [number, number, number, number];
  lost: number;
}

export type TrackerOptions = MatchSettings['tracker'] & { fps: number };

const toState = ([x1, y1, x2, y2]: Box): [number, number, number, number] => [
  (x1 + x2) / 2,
  (y1 + y2) / 2,
  x2 - x1,
  y2 - y1,
];
const toBox = ([cx, cy, w, h]: readonly number[]): Box => [
  cx! - w! / 2,
  cy! - h! / 2,
  cx! + w! / 2,
  cy! + h! / 2,
];

export function iou(a: Box, b: Box): number {
  const ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const inter = ix * iy;
  const union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter;
  return union > 0 ? inter / union : 0;
}

export class BoxTracker {
  private tracks: TrackState[] = [];
  private nextId = 1;
  private readonly maxLost: number;

  constructor(private readonly o: TrackerOptions) {
    this.maxLost = Math.max(1, Math.round(o.maxLostS * o.fps));
  }

  update(detections: readonly Detection[]): TrackedBox[] {
    for (const t of this.tracks) {
      for (let k = 0; k < 4; k++) t.s[k] = t.s[k]! + t.v[k]!;
      t.s[2] = Math.max(1, t.s[2]);
      t.s[3] = Math.max(1, t.s[3]);
    }
    const high = detections.flatMap((d, i) => (d.score >= this.o.highScore ? [i] : []));
    const low = detections.flatMap((d, i) =>
      d.score >= this.o.lowScore && d.score < this.o.highScore ? [i] : [],
    );
    const out: TrackedBox[] = [];
    const matched = new Set<number>();

    const match = (trackIdx: number[], detIdx: number[], minIou: number): Set<number> => {
      const used = new Set<number>();
      if (!trackIdx.length || !detIdx.length) return used;
      const cost = trackIdx.map((ti) =>
        detIdx.map((di) => 1 - iou(toBox(this.tracks[ti]!.s), detections[di]!.box)),
      );
      for (const [r, c] of assignWithin(cost, 1 - minIou)) {
        const t = this.tracks[trackIdx[r]!]!;
        const di = detIdx[c]!;
        this.correct(t, toState(detections[di]!.box));
        matched.add(trackIdx[r]!);
        used.add(di);
        out.push({ id: t.id, box: detections[di]!.box, detection: di });
      }
      return used;
    };

    const all = this.tracks.map((_, i) => i);
    const usedHigh = match(all, high, this.o.matchIou);
    const active = all.filter((i) => !matched.has(i) && this.tracks[i]!.lost === 0);
    match(active, low, this.o.lowMatchIou);

    this.tracks.forEach((t, i) => {
      if (!matched.has(i)) t.lost += 1;
    });
    this.tracks = this.tracks.filter((t) => t.lost <= this.maxLost);
    for (const di of high) {
      if (usedHigh.has(di)) continue;
      const t: TrackState = { id: this.nextId++, s: toState(detections[di]!.box), v: [0, 0, 0, 0], lost: 0 };
      this.tracks.push(t);
      out.push({ id: t.id, box: detections[di]!.box, detection: di });
    }
    return out;
  }

  private correct(t: TrackState, z: [number, number, number, number]) {
    const gap = t.lost + 1;
    for (let k = 0; k < 4; k++) {
      const residual = z[k]! - t.s[k]!;
      t.s[k] = t.s[k]! + this.o.alpha * residual;
      t.v[k] = t.v[k]! + (this.o.beta * residual) / gap;
    }
    t.lost = 0;
  }
}
