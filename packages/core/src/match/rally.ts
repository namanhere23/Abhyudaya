import { round } from '../video/signal';
import { ballEvents, ballRuns, type BallEvent } from './ball';
import { fitFlight, type FlightAnchor, type FlightFit } from './flight';
import { applyHomography, distance, type Mat3, type Point } from './geometry';
import type { Camera } from './camera';
import { POSE_SUMMARY, type CourtDefinition, type MatchPlayerTrack, type MatchSettings } from './schemas';

/**
 * From ball events to hits, flights, shots and rallies (P25). A change of direction close to a player's
 * wrist (or body, without a pose) is that player's hit; elsewhere it is a bounce in ball sports or a net
 * contact. Rallies are separated by ball inactivity. Shot types follow the configured racket rules, which
 * describe what was measured (where the wrist was, how fast the ball left), not how good the shot was.
 */

export type ShotType = 'serve' | 'smash' | 'overhead' | 'volley' | 'forehand' | 'backhand' | 'hit';
export const SHOT_TYPES: readonly ShotType[] = [
  'serve',
  'smash',
  'overhead',
  'volley',
  'forehand',
  'backhand',
  'hit',
];

export interface Shot {
  frame: number;
  rally: number;
  player: string | null;
  type: ShotType;
  confidence: number;
  /** From the 3D fit of the flight that followed, when the camera allowed it. */
  speedKmh: number | null;
  heightM: number | null;
}

export interface Landing {
  frame: number;
  x: number;
  y: number;
  in: boolean;
}

export interface Rally {
  index: number;
  startFrame: number;
  endFrame: number;
  durationS: number;
  shots: number;
  firstPlayer: string | null;
  lastPlayer: string | null;
  end: 'landing' | 'bounce' | 'lost';
  landing: Landing | null;
}

export interface Flight {
  from: number;
  to: number;
  fit: FlightFit | null;
}

export interface RallyAnalysis {
  rallies: Rally[];
  shots: Shot[];
  flights: Flight[];
  bounces: Landing[];
  landings: Landing[];
  /** Hits for which a pose was available at contact. */
  hitsWithPose: number;
}

interface PlayerFrame {
  key: string;
  hand: 'right' | 'left';
  foot: Point;
  heightPx: number;
  pose: readonly number[] | null;
}

type Kind = 'hit' | 'bounce' | 'net' | 'stop' | 'appear' | 'vanish';
interface Classified {
  frame: number;
  kind: Kind;
  player: PlayerFrame | null;
  ball: Point | null;
}

export interface RallyContext {
  fps: number;
  diagonal: number;
  court: CourtDefinition;
  imageToCourt: Mat3;
  camera: Camera | null;
  players: readonly MatchPlayerTrack[];
  settings: MatchSettings;
}

function frameOf(p: MatchPlayerTrack, frame: number, reach: number): PlayerFrame | null {
  for (let d = 0; d <= reach; d++)
    for (const f of d ? [frame - d, frame + d] : [frame]) {
      const i = f - p.start;
      const s = p.samples[i];
      if (!s) continue;
      return {
        key: p.key,
        hand: p.hand,
        foot: [s[0], s[1]],
        heightPx: Math.max(1, s[2]),
        pose: p.pose?.[i] ?? null,
      };
    }
  return null;
}

const xy = (pose: readonly number[], at: number): Point => [pose[at]!, pose[at + 1]!];

/** How far the ball is from where this player could strike it, in body heights. */
function reachOf(p: PlayerFrame, ball: Point): number {
  if (p.pose) {
    const d = Math.min(
      distance(ball, xy(p.pose, POSE_SUMMARY.leftWrist)),
      distance(ball, xy(p.pose, POSE_SUMMARY.rightWrist)),
    );
    return d / p.heightPx;
  }
  const top = p.foot[1] - p.heightPx;
  const y = Math.min(p.foot[1], Math.max(top, ball[1]));
  return distance(ball, [p.foot[0], y]) / p.heightPx;
}

function hitter(ctx: RallyContext, frame: number, ball: Point): PlayerFrame | null {
  let best: PlayerFrame | null = null;
  let bestReach = ctx.settings.shots.hitReach;
  for (const p of ctx.players) {
    const pf = frameOf(p, frame, 2);
    if (!pf) continue;
    const r = reachOf(pf, ball);
    if (r <= bestReach) {
      bestReach = r;
      best = pf;
    }
  }
  return best;
}

function isOverhead(p: PlayerFrame, ball: Point | null, margin: number): boolean {
  if (p.pose) {
    const wrist = xy(p.pose, p.hand === 'right' ? POSE_SUMMARY.rightWrist : POSE_SUMMARY.leftWrist);
    const nose = xy(p.pose, POSE_SUMMARY.nose);
    return wrist[1] < nose[1] - margin * p.heightPx;
  }
  return !!ball && ball[1] < p.foot[1] - (1 + margin) * p.heightPx;
}

/** Racket side of the body at contact: the wrist on the racket shoulder's side is a forehand. */
function side(p: PlayerFrame): 'forehand' | 'backhand' | null {
  if (!p.pose) return null;
  const right = p.hand === 'right';
  const racketShoulder = xy(p.pose, right ? POSE_SUMMARY.rightShoulder : POSE_SUMMARY.leftShoulder);
  const otherShoulder = xy(p.pose, right ? POSE_SUMMARY.leftShoulder : POSE_SUMMARY.rightShoulder);
  const wrist = xy(p.pose, right ? POSE_SUMMARY.rightWrist : POSE_SUMMARY.leftWrist);
  const axis: Point = [racketShoulder[0] - otherShoulder[0], racketShoulder[1] - otherShoulder[1]];
  const len = Math.hypot(axis[0], axis[1]);
  if (len < 0.08 * p.heightPx) return null;
  const mid: Point = [(racketShoulder[0] + otherShoulder[0]) / 2, (racketShoulder[1] + otherShoulder[1]) / 2];
  const along = ((wrist[0] - mid[0]) * axis[0] + (wrist[1] - mid[1]) * axis[1]) / len;
  return along >= 0 ? 'forehand' : 'backhand';
}

function landingAt(
  ctx: RallyContext,
  frame: number,
  image: Point | null,
  onFloor: Point | null,
): Landing | null {
  const at = onFloor ?? (image ? applyHomography(ctx.imageToCourt, image) : null);
  if (!at) return null;
  const [x1, y1, x2, y2] = ctx.court.inBounds;
  return {
    frame,
    x: round(at[0], 2),
    y: round(at[1], 2),
    in: at[0] >= x1 && at[0] <= x2 && at[1] >= y1 && at[1] <= y2,
  };
}

export function analyseRallies(ball: readonly (Point | null)[], ctx: RallyContext): RallyAnalysis {
  const s = ctx.settings;
  const opts = { ...s.ball, fps: ctx.fps, diagonal: ctx.diagonal };
  const events: Classified[] = ballEvents(ball, opts).map((e: BallEvent) => {
    const at = ball[e.frame] ?? null;
    // A ball that turns, or first appears (a serve leaving the racket), within a player's reach was hit.
    const p = (e.kind === 'turn' || e.kind === 'appear') && at ? hitter(ctx, e.frame, at) : null;
    if (p) return { frame: e.frame, kind: 'hit', player: p, ball: at };
    if (e.kind !== 'turn') return { frame: e.frame, kind: e.kind, player: null, ball: at };
    return { frame: e.frame, kind: ctx.court.bounces ? 'bounce' : 'net', player: null, ball: at };
  });

  // Rally windows: runs of ball activity closer together than the configured pause.
  const gap = Math.round(s.rallies.gapS * ctx.fps);
  const windows: [number, number][] = [];
  for (const [a, b] of ballRuns(ball)) {
    const last = windows[windows.length - 1];
    if (last && a - last[1] <= gap) last[1] = b;
    else windows.push([a, b]);
  }

  const terminal = s.flight.terminalMs[ctx.court.projectile] ?? null;
  const rallies: Rally[] = [];
  const shots: Shot[] = [];
  const flights: Flight[] = [];
  const bounces: Landing[] = [];
  const landings: Landing[] = [];
  let hitsWithPose = 0;

  for (const [a, b] of windows) {
    const inside = events.filter((e) => e.frame >= a && e.frame <= b);
    const hits = inside.filter((e) => e.kind === 'hit');
    if (hits.length < s.rallies.minShots || (b - a + 1) / ctx.fps < s.rallies.minS) continue;
    const index = rallies.length + 1;

    // Flights between consecutive events, each fitted in 3D when the camera allows.
    const boundaries = [...inside];
    if (!boundaries.length || boundaries[0]!.frame > a)
      boundaries.unshift({ frame: a, kind: 'appear', player: null, ball: ball[a] ?? null });
    if (boundaries[boundaries.length - 1]!.frame < b)
      boundaries.push({ frame: b, kind: 'vanish', player: null, ball: ball[b] ?? null });
    const fitAfter = new Map<number, FlightFit>();
    let finalFit: FlightFit | null = null;
    const anchor = (e: Classified): FlightAnchor => {
      if (e.kind === 'hit' && e.player) {
        const at = applyHomography(ctx.imageToCourt, e.player.foot);
        if (at)
          return {
            kind: 'player',
            at,
            heightM: isOverhead(e.player, e.ball, s.shots.overheadMargin)
              ? s.flight.overheadHeightM
              : s.flight.hitHeightM,
          };
      }
      return e.kind === 'bounce' || e.kind === 'stop' ? { kind: 'floor' } : { kind: 'free' };
    };
    for (let i = 0; i + 1 < boundaries.length; i++) {
      const from = boundaries[i]!;
      const to = boundaries[i + 1]!;
      if (from.kind === 'stop') continue;
      const frames: number[] = [];
      const points: Point[] = [];
      for (let f = from.frame; f <= to.frame; f++) {
        const p = ball[f];
        if (p) {
          frames.push(f);
          points.push(p);
        }
      }
      let fit: FlightFit | null = null;
      if (ctx.camera && frames.length >= s.flight.minPoints)
        fit = fitFlight(
          ctx.camera,
          { frames, points, fps: ctx.fps, start: anchor(from), end: anchor(to), terminalMs: terminal },
          s.flight,
        );
      flights.push({ from: from.frame, to: to.frame, fit });
      if (fit?.ok) fitAfter.set(from.frame, fit);
      if (to.frame === b) finalFit = fit?.ok ? fit : null;
      if (fit?.ok && to.kind === 'bounce') {
        const l = landingAt(ctx, to.frame, null, [fit.end[0], fit.end[1]]);
        if (l) bounces.push(l);
      }
    }

    hits.forEach((h, n) => {
      const p = h.player!;
      if (p.pose) hitsWithPose += 1;
      const fit = fitAfter.get(h.frame) ?? null;
      let type: ShotType;
      let confidence = p.pose ? 0.8 : 0.4;
      if (n === 0) type = 'serve';
      else if (ctx.court.shotRules !== 'racket') type = 'hit';
      else if (isOverhead(p, h.ball, s.shots.overheadMargin)) {
        if (fit) {
          type =
            fit.speedKmh >= s.shots.smashMinKmh && fit.downDeg >= s.shots.smashMinDownDeg
              ? 'smash'
              : 'overhead';
        } else {
          const w = s.ball.turnWindow;
          const after = ball[h.frame + w];
          const heightsPerS = h.ball && after ? (distance(h.ball, after) * ctx.fps) / w / p.heightPx : 0;
          type = heightsPerS >= s.shots.smash2dHeightsPerS ? 'smash' : 'overhead';
          confidence = Math.min(confidence, 0.5);
        }
      } else if (
        ctx.court.bounces &&
        !inside.some((e) => e.kind === 'bounce' && e.frame > hits[n - 1]!.frame && e.frame < h.frame)
      )
        type = 'volley';
      else {
        const sideOf = side(p);
        type = sideOf ?? 'hit';
        if (!sideOf) confidence = 0.3;
      }
      shots.push({
        frame: h.frame,
        rally: index,
        player: p.key,
        type,
        confidence,
        speedKmh: fit ? fit.speedKmh : null,
        heightM: fit ? fit.maxHeightM : null,
      });
    });

    const lastEvent = [...inside]
      .reverse()
      .find((e) => e.kind === 'stop' || e.kind === 'bounce' || e.kind === 'hit');
    let end: Rally['end'] = 'lost';
    let landing: Landing | null = null;
    if (lastEvent?.kind === 'stop') {
      end = 'landing';
      landing = landingAt(ctx, lastEvent.frame, lastEvent.ball, null);
      if (landing) landings.push(landing);
    } else if (lastEvent?.kind === 'bounce') {
      end = 'bounce';
      landing =
        bounces.find((l) => l.frame === lastEvent.frame) ??
        landingAt(ctx, lastEvent.frame, lastEvent.ball, null);
    } else if (finalFit && finalFit.end[2] <= s.rallies.landingMaxHeightM) {
      // The ball left view close to the floor: the fitted flight says where it came down.
      end = 'landing';
      landing = landingAt(ctx, b, null, [finalFit.end[0], finalFit.end[1]]);
      if (landing) landings.push(landing);
    }
    rallies.push({
      index,
      startFrame: a,
      endFrame: b,
      durationS: round((b - a + 1) / ctx.fps, 2),
      shots: hits.length,
      firstPlayer: hits[0]?.player?.key ?? null,
      lastPlayer: hits[hits.length - 1]?.player?.key ?? null,
      end,
      landing,
    });
  }
  return { rallies, shots, flights, bounces, landings, hitsWithPose };
}
