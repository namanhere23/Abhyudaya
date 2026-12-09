import { describe, expect, it } from 'vitest';
import {
  analyseMatch,
  calibrateCourt,
  matchFindings,
  matchObservations,
  MatchAnalysisError,
  type CourtDefinition,
  type MatchSettings,
} from './index';
import { cameraLookingAt, syntheticMatch } from './synthetic';
import { TEST_BADMINTON_COURT, TEST_MATCH_SETTINGS } from './testing';

const W = 1920;
const H = 1080;
const camera = cameraLookingAt([3.05, -4, 5], [3.05, 7, 0], 1500, W, H);
// The synthetic generator flies drag-free arcs, so the fit uses the same physics here.
const settings: MatchSettings = {
  ...TEST_MATCH_SETTINGS,
  flight: { ...TEST_MATCH_SETTINGS.flight, terminalMs: { shuttle: null, ball: null } },
};

function run(
  court: CourtDefinition = TEST_BADMINTON_COURT,
  extra: Partial<Parameters<typeof syntheticMatch>[0]> = {},
) {
  const m = syntheticMatch({
    court,
    camera,
    width: W,
    height: H,
    fps: 30,
    rallies: 3,
    shotsPerRally: 5,
    flightS: 0.9,
    restS: 3,
    overhead: [2],
    backhand: [3],
    noisePx: 1,
    seed: 3,
    ...extra,
  });
  const cal = calibrateCourt(court, m.clicks, { width: W, height: H }, settings);
  return { m, a: analyseMatch(matchObservations.parse(m.observations), court, cal, settings) };
}

describe('match analysis on a synthetic badminton match (P25-T03)', () => {
  it('finds every rally and attributes every hit to the right player', () => {
    const { m, a } = run();
    expect(a.summary.rallies).toBe(3);
    expect(a.rallies.map((r) => r.shots)).toEqual([5, 5, 5]);
    expect(a.shots).toHaveLength(m.truth.hits.length);
    a.shots.forEach((s, i) => {
      expect(Math.abs(s.frame - m.truth.hits[i]!.frame)).toBeLessThanOrEqual(2);
      expect(s.player).toBe(m.truth.hits[i]!.player);
    });
    expect(a.rallies[0]!.firstPlayer).toBe('P1');
  });

  it('labels serves, overheads and the racket side from the pose at contact', () => {
    const { a } = run();
    const byShot = (n: number) => a.shots.filter((_, i) => i % 5 === n).map((s) => s.type);
    expect(byShot(0)).toEqual(['serve', 'serve', 'serve']);
    expect(byShot(2)).toEqual(['overhead', 'overhead', 'overhead']);
    expect(byShot(3)).toEqual(['backhand', 'backhand', 'backhand']);
    expect(byShot(1)).toEqual(['forehand', 'forehand', 'forehand']);
    const p1 = a.players.find((p) => p.key === 'P1')!;
    expect(p1.hits).toBe(9);
    expect(p1.shots.serve).toBe(3);
  });

  it('fits flights in 3D and puts the final shuttle on the floor inside the court', () => {
    const { a } = run();
    expect(a.calibration.camera3d).toBe(true);
    expect(a.calibration.cameraHeightM).toBeCloseTo(5, 1);
    expect(a.ball!.flights3d).toBeGreaterThanOrEqual(12);
    expect(a.ball!.maxHeightM!).toBeGreaterThan(2.4);
    expect(a.ball!.maxHeightM!).toBeLessThan(6);
    for (const r of a.rallies) {
      expect(r.end).toBe('landing');
      expect(r.landing!.in).toBe(true);
    }
  });

  it('measures each player on their own half and reports findings', () => {
    const { m, a } = run();
    const truthDistance = (key: string) => {
      const pts = m.truth.positions[key]!;
      let d = 0;
      for (let i = 1; i < pts.length; i++)
        d += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
      return d;
    };
    for (const p of a.players) {
      const truth = truthDistance(p.key);
      expect(Math.abs(p.movement.distanceM - truth) / truth).toBeLessThan(0.08);
      expect(p.movement.half).toBe(p.key === 'P1' ? 'near' : 'far');
    }
    expect(a.confidence).toBeGreaterThan(0.5);
    const codes = matchFindings(a, settings.findings).map((f) => f.code);
    expect(codes).toContain('most_distance');
    expect(codes).not.toContain('tracking_low');
  });

  it('keeps 2D results when the camera cannot be recovered, and refuses clips it cannot analyse', () => {
    const m = syntheticMatch({
      court: TEST_BADMINTON_COURT,
      camera,
      width: W,
      height: H,
      fps: 30,
      rallies: 1,
      shotsPerRally: 3,
      flightS: 0.9,
      restS: 3,
      overhead: [],
      backhand: [],
      noisePx: 0,
      seed: 1,
    });
    const cal = calibrateCourt(TEST_BADMINTON_COURT, m.clicks, { width: W, height: H }, settings);
    const flat = analyseMatch(
      m.observations,
      TEST_BADMINTON_COURT,
      { ...cal, camera: null, cameraIssue: 'degenerate' },
      settings,
    );
    expect(flat.summary.rallies).toBe(1);
    expect(flat.ball!.flights3d).toBe(0);
    expect(flat.warnings).toContain('no_3d');
    expect(() => analyseMatch({ ...m.observations, fps: 10 }, TEST_BADMINTON_COURT, cal, settings)).toThrow(
      MatchAnalysisError,
    );
    const kabaddi: CourtDefinition = { ...TEST_BADMINTON_COURT, projectile: 'none', shotRules: 'none' };
    const moves = analyseMatch(m.observations, kabaddi, cal, settings);
    expect(moves.ball).toBeNull();
    expect(moves.players[0]!.movement.distanceM).toBeGreaterThan(0);
  });

  it('validates observations: one ball entry per frame and tracks inside the clip', () => {
    const { m } = run();
    expect(matchObservations.safeParse({ ...m.observations, ball: [[1, 2]] }).success).toBe(false);
    const late = { ...m.observations.players[0]!, start: m.observations.frameCount };
    expect(matchObservations.safeParse({ ...m.observations, players: [late] }).success).toBe(false);
  });
});
