import { applyHomography, distance, type Mat3, type Point } from './geometry';
import type { CourtDefinition, MatchPlayerTrack, MatchSettings, PoseSummary } from './schemas';

/**
 * Joins tracker fragments into the players of a match (P25). Fragments that never overlap in time are
 * chained when the second starts where the first could have run to (court distance within the speed limit
 * over the gap) and the shirt colour agrees. Chains that spend most of their time outside the court (an
 * umpire at the net, a coach on the bench) are dropped; of the rest the longest are the players, and anything
 * else (a passer-by) goes too. Teams start from the side of the net.
 */

export type Rgb = readonly [number, number, number];

export interface TrackletSample {
  foot: Point;
  heightPx: number;
  pose: PoseSummary | null;
  colour: Rgb | null;
}

export interface Tracklet {
  id: number;
  start: number;
  /** One entry per frame from `start`; null where the tracker had no detection. */
  samples: readonly (TrackletSample | null)[];
}

export interface LinkOptions {
  fps: number;
  maxPlayers: number;
  /** Court y of the net or midline. */
  netY: number;
  court: Pick<CourtDefinition, 'width' | 'length'>;
  imageToCourt: Mat3;
  players: Pick<
    MatchSettings['players'],
    | 'minTrackletS'
    | 'linkMaxGapS'
    | 'maxSpeedMs'
    | 'linkColourWeight'
    | 'inCourtMarginM'
    | 'minInCourtShare'
    | 'teamWindowS'
  >;
}

interface Summary {
  t: Tracklet;
  first: number;
  last: number;
  firstCourt: Point | null;
  lastCourt: Point | null;
  colour: Rgb | null;
  observed: number;
  inCourt: number;
}

interface Chain {
  members: Summary[];
  last: number;
  lastCourt: Point | null;
  colour: [number, number, number];
  colourN: number;
  observed: number;
  inCourt: number;
}

const MAX_RGB_DISTANCE = Math.sqrt(3 * 255 * 255);

function summarise(t: Tracklet, o: LinkOptions): Summary | null {
  const m = o.players.inCourtMarginM;
  let first = -1;
  let last = -1;
  let observed = 0;
  let inCourt = 0;
  const colour: [number, number, number] = [0, 0, 0];
  let colourN = 0;
  t.samples.forEach((s, i) => {
    if (!s) return;
    if (first < 0) first = i;
    last = i;
    observed += 1;
    const at = applyHomography(o.imageToCourt, s.foot);
    if (at && at[0] >= -m && at[0] <= o.court.width + m && at[1] >= -m && at[1] <= o.court.length + m)
      inCourt += 1;
    if (s.colour) {
      for (let k = 0; k < 3; k++) colour[k] = colour[k]! + s.colour[k]!;
      colourN += 1;
    }
  });
  if (first < 0) return null;
  return {
    t,
    first: t.start + first,
    last: t.start + last,
    firstCourt: applyHomography(o.imageToCourt, t.samples[first]!.foot),
    lastCourt: applyHomography(o.imageToCourt, t.samples[last]!.foot),
    colour: colourN ? (colour.map((c) => c / colourN) as unknown as Rgb) : null,
    observed,
    inCourt,
  };
}

export function linkTracklets(tracklets: readonly Tracklet[], o: LinkOptions): MatchPlayerTrack[] {
  const minObserved = Math.max(1, Math.round(o.players.minTrackletS * o.fps));
  const maxGap = Math.round(o.players.linkMaxGapS * o.fps);
  const summaries = tracklets
    .map((t) => summarise(t, o))
    .filter((s): s is Summary => !!s && s.observed >= minObserved)
    .sort((a, b) => a.first - b.first || a.t.id - b.t.id);

  const chains: Chain[] = [];
  for (const s of summaries) {
    let best: Chain | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const c of chains) {
      const gap = s.first - c.last;
      if (gap <= 0 || gap > maxGap) continue;
      const reach = o.players.maxSpeedMs * (gap / o.fps) + 0.5;
      const d = c.lastCourt && s.firstCourt ? distance(c.lastCourt, s.firstCourt) : reach;
      if (d > reach) continue;
      const colourCost =
        c.colourN && s.colour
          ? distance3(c.colour.map((v) => v / c.colourN) as unknown as Rgb, s.colour) / MAX_RGB_DISTANCE
          : 0.5;
      const cost = d / reach + o.players.linkColourWeight * colourCost;
      if (cost < bestCost) {
        bestCost = cost;
        best = c;
      }
    }
    if (best) {
      best.members.push(s);
      best.last = s.last;
      best.lastCourt = s.lastCourt;
      best.observed += s.observed;
      best.inCourt += s.inCourt;
      if (s.colour) {
        for (let k = 0; k < 3; k++) best.colour[k] = best.colour[k]! + s.colour[k]!;
        best.colourN += 1;
      }
    } else {
      chains.push({
        members: [s],
        last: s.last,
        lastCourt: s.lastCourt,
        colour: s.colour ? [...s.colour] : [0, 0, 0],
        colourN: s.colour ? 1 : 0,
        observed: s.observed,
        inCourt: s.inCourt,
      });
    }
  }

  const kept = chains
    .filter((c) => c.inCourt >= o.players.minInCourtShare * c.observed)
    .sort((a, b) => b.observed - a.observed)
    .slice(0, o.maxPlayers);
  const built = kept.map((c) => build(c, o));
  built.sort((a, b) => (a.team === b.team ? a.meanX - b.meanX : a.team === 'A' ? -1 : 1));
  return built.map(({ track }, i) => ({ ...track, key: `P${i + 1}` }));
}

const distance3 = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function build(c: Chain, o: LinkOptions) {
  const start = c.members[0]!.first;
  const end = c.last;
  const samples: ([number, number, number] | null)[] = new Array(end - start + 1).fill(null);
  const pose: (number[] | null)[] = new Array(end - start + 1).fill(null);
  const ys: number[] = [];
  const xs: number[] = [];
  const window = start + Math.round(o.players.teamWindowS * o.fps);
  for (const m of c.members) {
    m.t.samples.forEach((s, i) => {
      if (!s) return;
      const frame = m.t.start + i;
      if (frame < start || frame > end) return;
      samples[frame - start] = [s.foot[0], s.foot[1], s.heightPx];
      pose[frame - start] = s.pose ? [...s.pose] : null;
      const court = applyHomography(o.imageToCourt, s.foot);
      if (court) {
        xs.push(court[0]);
        if (frame <= window) ys.push(court[1]);
      }
    });
  }
  const near = ys.filter((y) => y < o.netY).length;
  const team: 'A' | 'B' = near * 2 >= ys.length ? 'A' : 'B';
  const colour = c.colourN
    ? (c.colour.map((v) => Math.round(v / c.colourN)) as [number, number, number])
    : undefined;
  const track: MatchPlayerTrack = {
    key: 'P0',
    team,
    hand: 'right',
    start,
    samples,
    pose,
    ...(colour && { colour }),
  };
  return { track, team, meanX: xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0 };
}

/**
 * Tracks found on every `every`-th analysed frame (people and poses are detected less often than the ball),
 * placed back on the analysed frames: sample k lands on frame k × every, with nothing in between.
 */
export function spreadTracks(tracks: readonly MatchPlayerTrack[], every: number, frameCount: number) {
  if (every === 1) return [...tracks];
  return tracks.map((t) => {
    const start = t.start * every;
    const last = Math.min(frameCount - 1, start + (t.samples.length - 1) * every);
    const samples: ([number, number, number] | null)[] = new Array(last - start + 1).fill(null);
    const pose: (number[] | null)[] | undefined = t.pose && new Array(last - start + 1).fill(null);
    t.samples.forEach((s, k) => {
      const i = k * every;
      if (i >= samples.length) return;
      samples[i] = s;
      if (pose) pose[i] = t.pose?.[k] ?? null;
    });
    return { ...t, start, samples, ...(pose && { pose }) };
  });
}
