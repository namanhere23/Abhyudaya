import { describe, expect, it } from 'vitest';
import {
  ballEvents,
  cleanBallTrack,
  flightPositions,
  pickBallTrack,
  project,
  type BallCandidate,
  type Point,
  type Vec3,
} from './index';
import { GRAVITY } from '../video/jump';
import { cameraLookingAt, seeded, syntheticMatch } from './synthetic';
import { TEST_BADMINTON_COURT, TEST_MATCH_SETTINGS } from './testing';

const W = 1920;
const H = 1080;
const FPS = 30;
const camera = cameraLookingAt([3.05, -4, 5], [3.05, 7, 0], 1500, W, H);
const opts = { ...TEST_MATCH_SETTINGS.ball, fps: FPS, diagonal: Math.hypot(W, H) };

describe('ball track (P25-T03)', () => {
  it('starts on the fast ball, not on a brighter blob that barely moves, and coasts through an occlusion', () => {
    const ball = (t: number): Point => [300 + 14 * (t - 5), 700 - 10 * (t - 5) + 0.25 * (t - 5) ** 2];
    const shoe = (t: number): Point => [1300 + 1.5 * t, 900 + 0.5 * t];
    const candidates: BallCandidate[][] = Array.from({ length: 60 }, (_, t) => {
      const c: BallCandidate[] = [{ x: shoe(t)[0], y: shoe(t)[1], score: 0.95 }];
      if (t >= 5 && (t < 30 || t > 32)) c.push({ x: ball(t)[0], y: ball(t)[1], score: 0.7 });
      // Flicker at the edge of the frame (lights, crowd), never twice in a row.
      if (t % 7 === 0) c.push({ x: 1850, y: 40 + t, score: 0.3 });
      return c;
    });
    const track = pickBallTrack(candidates, opts);
    for (let t = 0; t < 60; t++) {
      if (t < 5 || (t >= 30 && t <= 32)) expect(track[t]).toBeNull();
      else expect(track[t]).toEqual(ball(t));
    }
  });

  it('drops a one-frame jump to a distractor but keeps the point where the ball was hit', () => {
    const pts: (Point | null)[] = Array.from({ length: 21 }, (_, i) =>
      i <= 10 ? [100 + 20 * i, 500] : [300 - 20 * (i - 10), 500 - 4 * (i - 10)],
    );
    pts[5] = [900, 100];
    const clean = cleanBallTrack(pts, opts);
    expect(clean[5]).toEqual([200, 500]);
    expect(clean[10]).toEqual([300, 500]);
  });

  it('drops chains of random blobs between rallies but keeps the flight, its hit and a smash slowing down', () => {
    const rand = seeded(4);
    // Frames 60–119: a flight hit back at frame 90; frames 140–160: a smash that loses speed fast at first.
    const path = (f: number): Point | null => {
      if (f >= 60 && f <= 90) {
        const t = f - 60;
        return [500 + 18 * t, 820 - 12 * t + 0.3 * t * t];
      }
      if (f > 90 && f <= 119) {
        const t = f - 90;
        return [1040 - 15 * t, 730 - 10 * t + 0.3 * t * t];
      }
      if (f >= 140 && f <= 160) {
        const t = f - 140;
        const s = 40 * (1 - Math.exp(-t / 2.5)) * 2.5 + 8 * t;
        return [700 + 0.3 * s, 600 + s];
      }
      return null;
    };
    const candidates: BallCandidate[][] = Array.from({ length: 200 }, (_, f) => {
      const c: BallCandidate[] = [{ x: 200 + rand() * 1500, y: 60 + rand() * 260, score: 0.3 }];
      const p = path(f);
      if (p) c.push({ x: p[0], y: p[1], score: 0.9 });
      return c;
    });
    const track = cleanBallTrack(pickBallTrack(candidates, opts), opts);
    const wrong = track.flatMap((p, f) => {
      const truth = path(f);
      if (!p) return truth ? [`missed ${f}`] : [];
      if (!truth) return [`noise ${f}`];
      return Math.hypot(p[0] - truth[0], p[1] - truth[1]) > 0.5 ? [`moved ${f}`] : [];
    });
    // A flight may lose its very last point to the noise right after it; nothing else is wrong.
    expect(wrong.filter((w) => w !== 'missed 119' && w !== 'missed 160')).toEqual([]);
  });
});

describe('ball events (P25-T03)', () => {
  const lob = (p0: Vec3, land: Point, seconds: number, rand: () => number) => {
    const v0: Vec3 = [
      (land[0] - p0[0]) / seconds,
      (land[1] - p0[1]) / seconds,
      -p0[2] / seconds + 0.5 * GRAVITY * seconds,
    ];
    const times = Array.from({ length: Math.round(seconds * FPS) }, (_, i) => i / FPS);
    return flightPositions(p0, v0, times, null).map((p) => {
      const q = project(camera, p)!;
      return [q[0] + (rand() * 2 - 1), q[1] + (rand() * 2 - 1)] as Point;
    });
  };

  it('sees no hit inside one flight, even where a lob seems to turn back at its top', () => {
    const rand = seeded(21);
    const flights: [Vec3, Point, number][] = [
      [[3, 11.5, 1], [3, 1.5], 1.4],
      [[1, 12, 1.2], [5, 2], 1.6],
      [[3, 1.5, 1], [3, 12], 1.5],
      [[5.5, 2, 2.4], [0.8, 11], 1.2],
    ];
    for (const [p0, land, s] of flights) {
      const track = lob(p0, land, s, rand);
      expect(ballEvents(track, opts).filter((e) => e.kind === 'turn')).toEqual([]);
    }
  });

  it('marks each hit at its contact frame', () => {
    const m = syntheticMatch({
      court: TEST_BADMINTON_COURT,
      camera,
      width: W,
      height: H,
      fps: FPS,
      rallies: 3,
      shotsPerRally: 5,
      flightS: 0.9,
      restS: 3,
      overhead: [2],
      backhand: [3],
      noisePx: 1,
      seed: 3,
    });
    const turns = ballEvents(m.observations.ball, opts)
      .filter((e) => e.kind === 'turn')
      .map((e) => e.frame);
    // Serves leave the racket where the shuttle first appears; every later hit is a turn.
    const serves = new Set([90, 315, 540]);
    expect(turns).toEqual(m.truth.hits.map((h) => h.frame).filter((f) => !serves.has(f)));
  });

  it('ends a flight where the shuttle comes to rest on the floor', () => {
    const rand = seeded(4);
    const fall = lob([3, 9, 2], [3, 4], 0.8, rand);
    const rest = fall[fall.length - 1]!;
    const still = Array.from({ length: 20 }, () => [rest[0] + rand() * 0.4, rest[1] + rand() * 0.4] as Point);
    const events = ballEvents([null, ...fall, ...still, null], opts);
    expect(events.map((e) => e.kind)).toEqual(['appear', 'stop', 'vanish']);
    expect(events[1]!.frame).toBe(fall.length);
  });
});
