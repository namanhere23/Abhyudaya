import { round } from '../video/signal';
import { MatchAnalysisError, type CourtCalibration } from './calibration';
import { courtTrack, movementStats, smoothTrack, type MovementStats } from './movement';
import { analyseRallies, SHOT_TYPES, type Landing, type Rally, type Shot, type ShotType } from './rally';
import type { CourtDefinition, MatchObservations, MatchSettings } from './schemas';

/**
 * The whole match analysis from observations (P25). The browser calls it for a preview and the server
 * calls it again on what was sent, so the stored numbers are the server's, computed by the same code.
 */

export interface PlayerResult {
  key: string;
  team: 'A' | 'B';
  hand: 'right' | 'left';
  movement: MovementStats;
  hits: number;
  shots: Record<ShotType, number>;
}

export type MatchWarning = 'no_3d' | 'ball_sparse' | 'player_sparse' | 'no_ball' | 'few_pose';

export interface MatchAnalysis {
  version: 1;
  fps: number;
  frameCount: number;
  durationS: number;
  court: { width: number; length: number; netY: number; projectile: CourtDefinition['projectile'] };
  calibration: {
    rmsPx: number;
    points: number;
    camera3d: boolean;
    cameraIssue: CourtCalibration['cameraIssue'];
    cameraHeightM: number | null;
  };
  players: PlayerResult[];
  rallies: Rally[];
  shots: Shot[];
  ball: {
    trackedPct: number;
    flights: number;
    flights3d: number;
    maxSpeedKmh: number | null;
    maxHeightM: number | null;
    bounces: Landing[];
    landings: Landing[];
  } | null;
  summary: {
    rallies: number;
    avgRallyShots: number;
    longestRallyShots: number;
    avgRallyS: number;
    totalDistanceM: number;
  };
  confidence: number;
  warnings: MatchWarning[];
}

const emptyShots = (): Record<ShotType, number> =>
  Object.fromEntries(SHOT_TYPES.map((t) => [t, 0])) as Record<ShotType, number>;

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0);

export function analyseMatch(
  obs: MatchObservations,
  court: CourtDefinition,
  calibration: CourtCalibration,
  settings: MatchSettings,
): MatchAnalysis {
  if (obs.fps < settings.minFps)
    throw new MatchAnalysisError(
      'low_fps',
      `Match analysis needs at least ${settings.minFps} analysed frames a second`,
    );
  const durationS = obs.frameCount / obs.fps;
  if (durationS > settings.maxMinutes * 60)
    throw new MatchAnalysisError('too_long', `Analyse at most ${settings.maxMinutes} minutes at a time`);
  if (!obs.players.some((p) => p.samples.some(Boolean)))
    throw new MatchAnalysisError('no_players', 'No player was tracked on this court');

  const netY = court.length / 2;
  const window = Math.max(1, Math.round(settings.players.smoothingS * obs.fps)) | 1;
  const maxGap = Math.round(settings.players.maxGapS * obs.fps);
  const players: PlayerResult[] = obs.players.map((p) => {
    const raw = courtTrack(p, obs.frameCount, calibration.imageToCourt);
    const smoothed = smoothTrack(raw, maxGap, window);
    return {
      key: p.key,
      team: p.team,
      hand: p.hand,
      movement: movementStats(smoothed, court, {
        ...settings.players,
        fps: obs.fps,
        courtMarginM: settings.courtMarginM,
      }),
      hits: 0,
      shots: emptyShots(),
    };
  });

  const warnings: MatchWarning[] = [];
  if (calibration.cameraIssue) warnings.push('no_3d');
  let ball: MatchAnalysis['ball'] = null;
  let rallies: Rally[] = [];
  let shots: Shot[] = [];
  let poseShare: number | null = null;
  if (court.projectile !== 'none') {
    if (!obs.ball.some(Boolean)) warnings.push('no_ball');
    else {
      const r = analyseRallies(obs.ball, {
        fps: obs.fps,
        diagonal: Math.hypot(obs.width, obs.height),
        court,
        imageToCourt: calibration.imageToCourt,
        camera: calibration.camera,
        players: obs.players,
        settings,
      });
      rallies = r.rallies;
      shots = r.shots;
      const fitted = r.flights.filter((f) => f.fit?.ok).map((f) => f.fit!);
      const trackedPct = (100 * obs.ball.filter(Boolean).length) / obs.frameCount;
      ball = {
        trackedPct: round(trackedPct, 1),
        flights: r.flights.length,
        flights3d: fitted.length,
        maxSpeedKmh: fitted.length ? Math.max(...fitted.map((f) => f.speedKmh)) : null,
        maxHeightM: fitted.length ? Math.max(...fitted.map((f) => f.maxHeightM)) : null,
        bounces: r.bounces,
        landings: r.landings,
      };
      if (trackedPct < settings.findings.lowBallPct) warnings.push('ball_sparse');
      if (shots.length) {
        poseShare = r.hitsWithPose / shots.length;
        if (poseShare * 100 < settings.findings.minPosePct) warnings.push('few_pose');
      }
      for (const shot of shots) {
        const p = players.find((x) => x.key === shot.player);
        if (!p) continue;
        p.hits += 1;
        p.shots[shot.type] += 1;
      }
    }
  }
  const coverage = players.map((p) => Math.min(1, p.movement.trackedS / durationS));
  if (coverage.some((c) => c * 100 < settings.findings.lowTrackingPct)) warnings.push('player_sparse');

  // Confidence: how much of the clip each source saw, weighted towards the players.
  const cw = settings.confidenceWeights;
  const parts: [number, number][] = [[mean(coverage), cw.players]];
  if (ball) parts.push([ball.trackedPct / 100, cw.ball]);
  if (poseShare !== null) parts.push([poseShare, cw.pose]);
  const weight = parts.reduce((s, [, w]) => s + w, 0);
  const confidence = weight ? round(parts.reduce((s, [v, w]) => s + v * w, 0) / weight, 2) : 0;

  const rallyShots = rallies.map((r) => r.shots);
  return {
    version: 1,
    fps: obs.fps,
    frameCount: obs.frameCount,
    durationS: round(durationS, 2),
    court: { width: court.width, length: court.length, netY, projectile: court.projectile },
    calibration: {
      rmsPx: round(calibration.rmsPx, 2),
      points: calibration.points,
      camera3d: !!calibration.camera,
      cameraIssue: calibration.cameraIssue,
      cameraHeightM: calibration.camera ? round(calibration.camera.centre[2], 2) : null,
    },
    players,
    rallies,
    shots,
    ball,
    summary: {
      rallies: rallies.length,
      avgRallyShots: round(mean(rallyShots), 1),
      longestRallyShots: rallyShots.length ? Math.max(...rallyShots) : 0,
      avgRallyS: round(mean(rallies.map((r) => r.durationS)), 1),
      totalDistanceM: round(
        players.reduce((s, p) => s + p.movement.distanceM, 0),
        1,
      ),
    },
    confidence,
    warnings,
  };
}
