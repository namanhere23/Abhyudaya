import { describe, expect, it } from 'vitest';
import {
  BoxTracker,
  calibrateCourt,
  courtTrack,
  linkTracklets,
  spreadTracks,
  movementStats,
  project,
  smoothTrack,
  type Box,
  type Detection,
  type Point,
  type Tracklet,
} from './index';
import { cameraLookingAt, seeded } from './synthetic';
import { TEST_BADMINTON_COURT, TEST_MATCH_SETTINGS } from './testing';

const FPS = 30;
const box = (cx: number, cy: number, w = 40, h = 100): Box => [
  cx - w / 2,
  cy - h / 2,
  cx + w / 2,
  cy + h / 2,
];

describe('tracker (P25-T02)', () => {
  it('keeps identities through a missed frame and through two players passing each other', () => {
    const tracker = new BoxTracker({ ...TEST_MATCH_SETTINGS.tracker, fps: FPS });
    const ids: Record<string, Set<number>> = { a: new Set(), b: new Set() };
    for (let f = 0; f < 60; f++) {
      const a = box(100 + f * 4, 300);
      const b = box(400 - f * 4, 330);
      const dets: Detection[] = [];
      if (f !== 20) dets.push({ box: a, score: 0.9 });
      dets.push({ box: b, score: 0.9 });
      for (const t of tracker.update(dets)) ids[dets[t.detection]!.box === a ? 'a' : 'b']!.add(t.id);
    }
    expect(ids.a!.size).toBe(1);
    expect(ids.b!.size).toBe(1);
    expect([...ids.a!][0]).not.toBe([...ids.b!][0]);
  });

  it('rescues a partly hidden player with a weak detection instead of starting a new track', () => {
    const tracker = new BoxTracker({ ...TEST_MATCH_SETTINGS.tracker, fps: FPS });
    const seen = new Set<number>();
    for (let f = 0; f < 20; f++) {
      const score = f >= 8 && f < 12 ? 0.3 : 0.9;
      for (const t of tracker.update([{ box: box(200 + f * 2, 300), score }])) seen.add(t.id);
    }
    expect(seen.size).toBe(1);
  });
});

describe('linking and movement (P25-T02)', () => {
  const W = 1920;
  const H = 1080;
  const cam = cameraLookingAt([3.05, -4, 5], [3.05, 7, 0], 1500, W, H);
  const clicks = Object.fromEntries(
    TEST_BADMINTON_COURT.calibration.map((id) => {
      const k = TEST_BADMINTON_COURT.keypoints[id]!;
      return [id, project(cam, [k[0], k[1], 0])!];
    }),
  );
  const cal = calibrateCourt(TEST_BADMINTON_COURT, clicks, { width: W, height: H }, TEST_MATCH_SETTINGS);
  // As analyseMatch smooths: the configured window and gap, in frames.
  const smooth = (raw: (Point | null)[]) =>
    smoothTrack(
      raw,
      Math.round(TEST_MATCH_SETTINGS.players.maxGapS * FPS),
      Math.round(TEST_MATCH_SETTINGS.players.smoothingS * FPS) | 1,
    );
  const o = { ...TEST_MATCH_SETTINGS.players, fps: FPS, courtMarginM: TEST_MATCH_SETTINGS.courtMarginM };
  const sample = (x: number, y: number, colour: [number, number, number]) => ({
    foot: project(cam, [x, y, 0])!,
    heightPx: 120,
    pose: null,
    colour,
  });

  it('chains fragments of one player, drops a passer-by and orders teams near side first', () => {
    const red: [number, number, number] = [200, 30, 30];
    const blue: [number, number, number] = [30, 30, 200];
    const frag = (
      id: number,
      start: number,
      n: number,
      x0: number,
      y: number,
      colour: typeof red,
    ): Tracklet => ({
      id,
      start,
      samples: Array.from({ length: n }, (_, i) => sample(x0 + i * 0.02, y, colour)),
    });
    const tracklets: Tracklet[] = [
      frag(1, 0, 60, 2, 3, red), // near player, part one
      frag(2, 75, 60, 3.5, 3, red), // near player after a 0.5 s gap
      frag(3, 0, 140, 3, 10, blue), // far player
      frag(4, 10, 20, 5, 12, [90, 200, 90]), // someone crossing the far court for 0.7 s
      frag(5, 100, 5, 1, 1, red), // a flicker shorter than the minimum tracklet
    ];
    const players = linkTracklets(tracklets, {
      fps: FPS,
      maxPlayers: 2,
      netY: TEST_BADMINTON_COURT.length / 2,
      court: TEST_BADMINTON_COURT,
      imageToCourt: cal.imageToCourt,
      players: TEST_MATCH_SETTINGS.players,
    });
    expect(players.map((p) => [p.key, p.team])).toEqual([
      ['P1', 'A'],
      ['P2', 'B'],
    ]);
    expect(players[0]!.start).toBe(0);
    expect(players[0]!.samples).toHaveLength(135);
    expect(players[0]!.samples.filter(Boolean)).toHaveLength(120);
    expect(players[0]!.colour).toEqual(red);
  });

  it('drops someone who stays beside the court, like an umpire at the net, even when seen longest', () => {
    const shirt: [number, number, number] = [120, 120, 120];
    const along = (id: number, start: number, n: number, x: number, y: number): Tracklet => ({
      id,
      start,
      samples: Array.from({ length: n }, (_, i) => sample(x + 0.01 * i, y, shirt)),
    });
    const players = linkTracklets(
      [
        along(1, 0, 60, 2, 3), // near player, fragmented
        along(2, 75, 60, 2.6, 3),
        along(3, 0, 140, 3, 10), // far player
        along(4, 0, 150, -1.4, 6.7), // umpire's chair beside the net, outside the sideline
      ],
      {
        fps: FPS,
        maxPlayers: 2,
        netY: TEST_BADMINTON_COURT.length / 2,
        court: TEST_BADMINTON_COURT,
        imageToCourt: cal.imageToCourt,
        players: TEST_MATCH_SETTINGS.players,
      },
    );
    expect(players.map((p) => [p.key, p.team, p.start])).toEqual([
      ['P1', 'A', 0],
      ['P2', 'B', 0],
    ]);
    expect(players[0]!.samples.filter(Boolean)).toHaveLength(120);
  });

  it('spreads tracks found on every n-th frame back onto the analysed frames', () => {
    const track = {
      key: 'P1',
      team: 'A' as const,
      hand: 'right' as const,
      start: 2,
      samples: [[10, 20, 100], null, [16, 20, 100]] as ([number, number, number] | null)[],
      pose: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], null, null],
    };
    const [spread] = spreadTracks([track], 3, 20);
    expect(spread!.start).toBe(6);
    expect(spread!.samples).toEqual([[10, 20, 100], null, null, null, null, null, [16, 20, 100]]);
    expect(spread!.pose).toEqual([[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], null, null, null, null, null, null]);
    expect(spreadTracks([track], 1, 20)[0]).toEqual(track);
  });

  it('measures distance and speed from noisy foot points without counting the jitter', () => {
    const rand = seeded(7);
    // 5 s walking 2 m/s along the court, then 1 s standing still; ±3 px detector jitter.
    const n = 6 * FPS;
    const samples = Array.from({ length: n }, (_, i) => {
      const y = 1 + Math.min(i / FPS, 5) * 2;
      const foot = project(cam, [3, y, 0])!;
      return [foot[0] + (rand() * 2 - 1) * 3, foot[1] + (rand() * 2 - 1) * 3, 120] as [
        number,
        number,
        number,
      ];
    });
    const track = { key: 'P1', team: 'A' as const, hand: 'right' as const, start: 0, samples };
    const raw = courtTrack(track, n, cal.imageToCourt);
    const stats = movementStats(smooth(raw), TEST_BADMINTON_COURT, o);
    expect(stats.distanceM).toBeGreaterThan(9.7);
    expect(stats.distanceM).toBeLessThan(10.6);
    expect(stats.maxSpeedMs).toBeGreaterThan(1.8);
    expect(stats.maxSpeedMs).toBeLessThan(2.6);
    expect(stats.trackedS).toBeCloseTo(6, 1);
    const total = stats.heatmap.seconds.reduce((s, v) => s + v, 0);
    expect(total).toBeCloseTo(6, 0);
    expect(stats.coveragePct).toBeGreaterThan(0);
    // Unsmoothed, the same jitter adds metres that were never walked.
    const jittery = movementStats(raw, TEST_BADMINTON_COURT, o);
    expect(jittery.distanceM).toBeGreaterThan(stats.distanceM + 1);
  });

  it('keeps the corners of quick side-to-side footwork while removing jitter', () => {
    const rand = seeded(5);
    // 20 s of shuffling ±1.2 m across the far half every 1.8 s (peaks above 4 m/s); ±2 px jitter.
    const n = 20 * FPS;
    const truth: Point[] = Array.from({ length: n }, (_, i) => [
      3 + 1.2 * Math.sin((2 * Math.PI * i) / 54),
      10,
    ]);
    const samples = truth.map(([x, y]) => {
      const foot = project(cam, [x, y, 0])!;
      return [foot[0] + (rand() * 2 - 1) * 2, foot[1] + (rand() * 2 - 1) * 2, 120] as [
        number,
        number,
        number,
      ];
    });
    let walked = 0;
    for (let i = 1; i < n; i++)
      walked += Math.hypot(truth[i]![0] - truth[i - 1]![0], truth[i]![1] - truth[i - 1]![1]);
    const raw = courtTrack({ key: 'P2', team: 'B', hand: 'right', start: 0, samples }, n, cal.imageToCourt);
    const stats = movementStats(smooth(raw), TEST_BADMINTON_COURT, o);
    expect(Math.abs(stats.distanceM - walked) / walked).toBeLessThan(0.03);
    expect(stats.maxSpeedMs).toBeGreaterThan(3.8);
    expect(stats.half).toBe('far');
  });

  it('bridges short gaps only', () => {
    const pts: (Point | null)[] = [[0, 0], null, null, [3, 0], null, null, null, null, null, [9, 0]];
    const out = smoothTrack(pts, 2, 1);
    expect(out[1]).toEqual([1, 0]);
    expect(out[5]).toBeNull();
  });
});
