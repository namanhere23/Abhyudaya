import { describe, expect, it } from 'vitest';
import {
  analyseMatch,
  applyHomography,
  calibrateCourt,
  matchObservations,
  type BallCandidate,
  type MatchSettings,
  type Tracklet,
  type TrackletSample,
} from '@khel/core';
import { cameraLookingAt, seeded, syntheticMatch } from '@khel/core/match/synthetic';
import { TEST_BADMINTON_COURT, TEST_MATCH_SETTINGS } from '@khel/core/match/testing';
import { ballCandidates, toGray } from './ball-candidates';
import { undoMark, nextPoint } from './CourtMarker';
import { analysisRate, frameAt } from './frames';
import { buildObservations, playerAt, poseSummary, searchRegion, TrackletBuilder } from './pipeline';

const W = 1920;
const H = 1080;
const court = TEST_BADMINTON_COURT;
const camera = cameraLookingAt([3.05, -4, 5], [3.05, 7, 0], 1500, W, H);
// The synthetic generator flies drag-free arcs, so the analysis uses the same physics.
const settings: MatchSettings = {
  ...TEST_MATCH_SETTINGS,
  flight: { ...TEST_MATCH_SETTINGS.flight, terminalMs: { shuttle: null, ball: null } },
};

describe('browser detection pipeline (P25)', () => {
  it('turns people seen every third frame and noisy ball candidates into the match the server analyses', () => {
    const m = syntheticMatch({
      court,
      camera,
      width: W,
      height: H,
      fps: 30,
      rallies: 2,
      shotsPerRally: 5,
      flightS: 0.9,
      restS: 3,
      overhead: [2],
      backhand: [3],
      noisePx: 1,
      seed: 5,
    });
    const cal = calibrateCourt(court, m.clicks, { width: W, height: H }, settings);
    const every = 3;
    const frames = m.observations.frameCount;
    const colours: Record<string, [number, number, number]> = { P1: [200, 30, 30], P2: [30, 30, 200] };
    const builder = new TrackletBuilder();
    // The tracker loses P1 once, mid-clip: two fragments of one player.
    const breakAt = Math.floor(frames / every / 2);
    for (const [i, p] of m.observations.players.entries()) {
      for (let k = 0; k * every < frames; k++) {
        const f = k * every;
        const s = p.samples[f - p.start];
        if (!s) continue;
        const id = p.key === 'P1' && k >= breakAt ? 10 : i + 1;
        if (p.key === 'P1' && (k === breakAt - 1 || k === breakAt)) continue;
        const sample: TrackletSample = {
          foot: [s[0], s[1]],
          heightPx: s[2],
          pose: p.pose?.[f - p.start] ?? null,
          colour: colours[p.key]!,
        };
        builder.add(k, id, sample);
      }
    }
    // An umpire on a chair beside the net, in view the whole time.
    const chair = applyHomography(cal.courtToImage, [-1.4, court.length / 2])!;
    for (let k = 0; k * every < frames; k++)
      builder.add(k, 99, { foot: chair, heightPx: 180, pose: null, colour: [90, 90, 90] });

    const rand = seeded(9);
    const candidates: BallCandidate[][] = m.observations.ball.map((b) => [
      ...(b ? [{ x: b[0], y: b[1], score: 0.9 }] : []),
      { x: rand() * W, y: rand() * H * 0.3, score: 0.3 },
    ]);

    const { observations, linked } = buildObservations({
      fps: 30,
      frames,
      width: W,
      height: H,
      modelVersion: 'test',
      every,
      tracklets: builder.tracklets(),
      candidates,
      court,
      calibration: cal,
      settings,
    });
    expect(matchObservations.safeParse(observations).success).toBe(true);
    expect(observations.players.map((p) => [p.key, p.team])).toEqual([
      ['P1', 'A'],
      ['P2', 'B'],
    ]);
    // Samples land on every third frame; the gaps are left for the analysis to bridge.
    expect(observations.players[0]!.samples.slice(0, 4).map(Boolean)).toEqual([true, false, false, true]);

    const fromBrowser = analyseMatch(observations, court, cal, settings);
    const truth = analyseMatch(m.observations, court, cal, settings);
    expect(fromBrowser.shots.length).toBe(m.truth.hits.length);
    expect(fromBrowser.rallies.length).toBe(2);
    for (const [i, p] of fromBrowser.players.entries()) {
      const full = truth.players[i]!.movement.distanceM;
      expect(Math.abs(p.movement.distanceM - full) / full).toBeLessThan(0.08);
    }
    // The tallest picture of each player can be traced back to the player it became.
    const s = linked[1]!.samples.find(Boolean)!;
    expect(playerAt(linked, linked[1]!.start + linked[1]!.samples.indexOf(s), [s[0], s[1]])).toBe('P2');
  });

  it('looks for people on the court and above it, within the frame', () => {
    const cal = calibrateCourt(
      court,
      { nearLeft: [400, 1000], nearRight: [1520, 1000], farRight: [1240, 300], farLeft: [680, 300] },
      { width: W, height: H },
      settings,
    );
    const r = searchRegion(court, cal, settings.courtMarginM, 2.5, { width: W, height: H });
    expect(r.x).toBeLessThan(400);
    expect(r.x + r.w).toBeGreaterThan(1520);
    expect(r.y).toBeLessThan(300 - 50);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.h).toBe(H);
    const broken = { courtToImage: [0, 0, 0, 0, 0, 0, 0, 0, 0] as const };
    expect(searchRegion(court, broken, 1, 2, { width: W, height: H })).toEqual({ x: 0, y: 0, w: W, h: H });
  });

  it('keeps nose, shoulders and wrists of a pose found on a crop, in frame pixels', () => {
    const landmarks = Array.from({ length: 33 }, (_, i) => ({ x: i / 100, y: 0.5 }));
    expect(poseSummary(landmarks, { x: 100, y: 200, size: 300 })).toEqual([
      100, 350, 133, 350, 136, 350, 145, 350, 148, 350,
    ]);
    expect(poseSummary(undefined, { x: 0, y: 0, size: 1 })).toBeNull();
  });

  it('proposes small moving blobs of the ball colour, in video pixels', () => {
    const w = 100;
    const h = 60;
    const frame = (blobs: { x: number; y: number; rgb: [number, number, number] }[]) => {
      const rgba = new Uint8ClampedArray(w * h * 4).fill(40);
      for (const b of blobs)
        for (let y = b.y; y < b.y + 3; y++)
          for (let x = b.x; x < b.x + 3; x++) rgba.set([...b.rgb, 255], (y * w + x) * 4);
      return rgba;
    };
    const white: [number, number, number] = [240, 240, 240];
    const red: [number, number, number] = [230, 40, 40];
    const prev = frame([
      { x: 20, y: 30, rgb: white },
      { x: 60, y: 10, rgb: red },
      { x: 80, y: 50, rgb: white },
    ]);
    const cur = frame([
      { x: 24, y: 30, rgb: white },
      { x: 64, y: 10, rgb: red },
      { x: 80, y: 50, rgb: white },
    ]);
    const o = { workWidthPx: w, diffThreshold: 28, minAreaPx: 2, maxAreaPx: 400, maxCandidates: 8 };
    const filtered = ballCandidates(toGray(prev, w, h), toGray(cur, w, h), cur, o, court.ballColour, 2);
    // Only the white blob that moved, where it is now: not where it was, not the red one, not the still one.
    expect(filtered).toHaveLength(1);
    expect(filtered[0]!.x).toBeCloseTo(2 * 25.5, 5);
    expect(filtered[0]!.y).toBeCloseTo(2 * 31.5, 5);
    const motionOnly = ballCandidates(toGray(prev, w, h), toGray(cur, w, h), cur, o, null, 2);
    expect(motionOnly.length).toBeGreaterThan(1);
  });

  it('analyses real frames: the video rate, or an even fraction of it', () => {
    expect(analysisRate(25, 30)).toBe(25);
    expect(analysisRate(60, 30)).toBe(30);
    expect(analysisRate(120, 30)).toBe(30);
    expect(analysisRate(60000 / 1001, 30)).toBeCloseTo(30000 / 1001, 9);
    const ntsc = 30000 / 1001;
    expect(frameAt(9000 / ntsc, ntsc)).toBe(9000);
    // 60 fps analysed at 30: the in-between frames belong to the frame before.
    expect([0, 1, 2, 3, 4].map((n) => frameAt(n / 60, 30))).toEqual([0, 0, 1, 1, 2]);
  });

  it('collects tracked boxes into tracklets with gaps where a person was missed', () => {
    const b = new TrackletBuilder();
    const s: TrackletSample = { foot: [1, 2], heightPx: 3, pose: null, colour: null };
    b.add(4, 7, s);
    b.add(6, 7, s);
    const [t] = b.tracklets() as [Tracklet];
    expect(t.start).toBe(4);
    expect(t.samples).toEqual([s, null, s]);
  });

  it('marks court points in order, skips hidden ones and undoes the latest step', () => {
    let m = { clicks: {}, skipped: [] as string[] } as {
      clicks: Record<string, [number, number]>;
      skipped: string[];
    };
    expect(nextPoint(court, m)).toBe('nearLeft');
    m = { ...m, clicks: { nearLeft: [1, 1] } };
    m = { ...m, skipped: ['nearRight'] };
    expect(nextPoint(court, m)).toBe('farRight');
    m = undoMark(court, m) as typeof m;
    expect(m.skipped).toEqual([]);
    expect(nextPoint(court, m)).toBe('nearRight');
    m = undoMark(court, m) as typeof m;
    expect(m.clicks).toEqual({});
  });
});
