import { round } from '../video/signal';
import type { MatchAnalysis } from './analyse';
import type { MatchSettings } from './schemas';

/**
 * Plain, rule-based observations about an analysed match (P25). They are always available, need no AI and
 * carry only codes and numbers; the screens turn them into English or Hindi sentences. The AI coaching
 * text, when switched on, is written from the same facts.
 */

export type MatchFindingCode =
  | 'most_distance'
  | 'low_coverage'
  | 'backhand_share'
  | 'smashes'
  | 'long_rallies'
  | 'short_rallies'
  | 'high_intensity'
  | 'tracking_low'
  | 'ball_low'
  | 'no_3d';

export interface MatchFinding {
  code: MatchFindingCode;
  player?: string;
  value?: number;
}

export function matchFindings(a: MatchAnalysis, o: MatchSettings['findings']): MatchFinding[] {
  const out: MatchFinding[] = [];
  const players = a.players;
  if (players.length > 1) {
    const top = [...players].sort((x, y) => y.movement.distanceM - x.movement.distanceM)[0]!;
    if (top.movement.distanceM > 0)
      out.push({ code: 'most_distance', player: top.key, value: top.movement.distanceM });
  }
  for (const p of players) {
    if (p.movement.trackedS && p.movement.coveragePct < o.lowCoveragePct)
      out.push({ code: 'low_coverage', player: p.key, value: p.movement.coveragePct });
    const sided = p.shots.forehand + p.shots.backhand;
    if (sided >= o.minSidedShots) {
      const share = (100 * p.shots.backhand) / sided;
      if (share >= o.backhandSharePct)
        out.push({ code: 'backhand_share', player: p.key, value: round(share, 0) });
    }
    if (p.movement.distanceM > 0) {
      const share = (100 * p.movement.highIntensityM) / p.movement.distanceM;
      if (share >= o.sprintSharePct)
        out.push({ code: 'high_intensity', player: p.key, value: round(share, 0) });
    }
    const tracked = a.durationS ? (100 * p.movement.trackedS) / a.durationS : 0;
    if (tracked < o.lowTrackingPct)
      out.push({ code: 'tracking_low', player: p.key, value: round(tracked, 0) });
  }
  const smasher = [...players].sort((x, y) => y.shots.smash - x.shots.smash)[0];
  if (smasher && smasher.shots.smash > 0)
    out.push({ code: 'smashes', player: smasher.key, value: smasher.shots.smash });
  if (a.summary.rallies >= 3) {
    if (a.summary.avgRallyShots >= o.longRallyShots)
      out.push({ code: 'long_rallies', value: a.summary.avgRallyShots });
    else if (a.summary.avgRallyShots <= o.shortRallyShots)
      out.push({ code: 'short_rallies', value: a.summary.avgRallyShots });
  }
  if (a.ball && a.ball.trackedPct < o.lowBallPct) out.push({ code: 'ball_low', value: a.ball.trackedPct });
  if (a.court.projectile !== 'none' && !a.calibration.camera3d) out.push({ code: 'no_3d' });
  return out;
}
