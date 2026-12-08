import { describe, expect, it } from 'vitest';
import {
  GRAVITY,
  VideoAnalysisError,
  analyseJump,
  analyseSprint,
  countReps,
  fillGaps,
  heightFromFlight,
  jointAngle,
  measureFromSignal,
  signalFromPose,
  type Landmark,
} from './index';

/** Deterministic pseudo-noise, so tests never flake. */
const noise = (i: number, amp: number) => amp * Math.sin(i * 12.9898) * Math.cos(i * 4.1414);

describe('jump height from flight time (P18-T04)', () => {
  const fps = 240;
  // A 0.5 s flight starting between frames: h = g·t²/8 ≈ 30.6 cm.
  const takeoff = 100.37;
  const flight = 0.5;
  const v0 = (GRAVITY * flight) / 2;
  const series = Array.from({ length: 300 }, (_, i) => {
    const t = (i - takeoff) / fps;
    const h = t > 0 && t < flight ? (v0 * t - (GRAVITY / 2) * t * t) * 100 : 0;
    return 40 + h + noise(i, 0.15);
  });

  it('finds take-off and landing within one frame and computes h = g·t²/8', () => {
    const r = analyseJump(series, { fps, minFps: 120 });
    expect(Math.abs(r.best.takeoffFrame - takeoff)).toBeLessThan(1);
    expect(Math.abs(r.best.landingFrame - (takeoff + flight * fps))).toBeLessThan(1);
    expect(Math.abs(r.best.flightMs - 500)).toBeLessThan(1000 / fps);
    expect(r.best.heightCm).toBeCloseTo(heightFromFlight(500), 0);
    expect(heightFromFlight(500)).toBeCloseTo(30.6, 1);
    expect(r.confidence).toBeGreaterThan(0.9);
  });

  it('refuses video below the minimum frame rate and a video with no jump', () => {
    expect(() => analyseJump(series, { fps: 60, minFps: 120 })).toThrow(VideoAnalysisError);
    try {
      analyseJump(series, { fps: 60, minFps: 120 });
    } catch (e) {
      expect((e as VideoAnalysisError).code).toBe('low_fps');
    }
    const flat = Array.from({ length: 100 }, (_, i) => 40 + noise(i, 0.2));
    expect(() => analyseJump(flat, { fps, minFps: 120 })).toThrow(/take-off/);
  });
});

describe('rep counting (P18-T05)', () => {
  const fps = 30;
  const cycle = (bottom: number, frames: number) =>
    Array.from({ length: frames }, (_, i) => {
      const phase = (i / frames) * 2 * Math.PI;
      return 170 - ((170 - bottom) * (1 - Math.cos(phase))) / 2;
    });

  it('counts full reps, flags a partial one and a too-fast one', () => {
    const signal = [
      ...Array(10).fill(170),
      ...cycle(75, 40),
      ...cycle(80, 45),
      ...cycle(125, 40), // never reaches the bottom: partial
      ...cycle(70, 40),
      ...cycle(70, 6), // 0.2 s: too fast to be a real rep
      ...Array(10).fill(170),
    ].map((v, i) => v + noise(i, 1));
    const r = countReps(signal, { fps, minFps: 30, low: 90, high: 160, minRepMs: 400 });
    expect(r.count).toBe(3);
    expect(r.partial).toBe(1);
    expect(r.invalid).toBe(1);
    expect(r.reps.map((x) => x.status)).toEqual(['valid', 'valid', 'partial', 'valid', 'too_fast']);
    expect(r.reps[0]!.minAngle).toBeLessThan(80);
  });

  it('ignores a wobble at the top and needs the athlete at the top before the first rep', () => {
    const r = countReps([120, 100, 80, 120, 170, 165, 150, 168, 170], {
      fps,
      minFps: 30,
      low: 90,
      high: 160,
      minRepMs: 0,
    });
    expect(r.count).toBe(0);
    expect(r.reps).toHaveLength(0);
  });

  it('measures the angle at a joint', () => {
    expect(jointAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(90);
    expect(jointAngle({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(180);
    expect(jointAngle({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull();
  });
});

describe('sprint line crossings (P18-T06)', () => {
  const fps = 60;
  // Accelerates at 4 m/s² for 2 s, then holds 8 m/s; starts 1 m behind the start line at frame 0.
  const pos = (t: number) => (t < 2 ? 2 * t * t : 8 + 8 * (t - 2)) - 1;
  const series = Array.from({ length: 360 }, (_, i) => pos(i / fps) + noise(i, 0.005));
  const timeAt = (x: number) => {
    const d = x + 1;
    return d <= 8 ? Math.sqrt(d / 2) : 2 + (d - 8) / 8;
  };

  it('interpolates each crossing to within one frame and reports splits', () => {
    const r = analyseSprint(series, { fps, minFps: 60, lines: [0, 10, 20, 30] });
    for (const c of r.crossings) expect(Math.abs(c.frame - timeAt(c.line) * fps)).toBeLessThan(1);
    expect(Math.abs(r.totalMs - (timeAt(30) - timeAt(0)) * 1000)).toBeLessThan(1000 / fps);
    expect(r.splitsMs).toHaveLength(3);
    expect(r.splitsMs.reduce((a, b) => a + b, 0)).toBeCloseTo(r.totalMs, 0);
  });

  it('bridges short detection gaps but never crosses a line it did not see', () => {
    const gappy = series.map((v, i) => (i % 5 === 0 ? null : v));
    expect(analyseSprint(gappy, { fps, minFps: 60, lines: [0, 30] }).totalMs).toBeGreaterThan(0);
    expect(fillGaps([1, null, 3, null, null, null, null, null, null, null, 9], 2)).toEqual([
      1,
      2,
      3,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      9,
    ]);
    expect(() => analyseSprint(series, { fps, minFps: 60, lines: [0, 500] })).toThrow(/500/);
    expect(() => analyseSprint(series, { fps: 30, minFps: 60, lines: [0, 30] })).toThrow(/60 fps/);
  });
});

describe('measurement from a pose signal', () => {
  it('distinguishes an unobserved rep cycle from an observed attempt that missed depth', () => {
    const setup = { kind: 'reps' as const, low: 90, high: 150, minRepMs: 400 };
    const options = { fps: 30, minFps: 30 };
    expect(() => measureFromSignal(setup, [170, 170, 170], options)).toThrow(/No complete movement/);
    expect(measureFromSignal(setup, [170, 110, 170], options)).toMatchObject({
      value: 0,
      outputs: { partial: 1 },
    });
  });
  it('turns each kind of analysis into the value stored as the result', () => {
    const jump = Array.from({ length: 200 }, (_, i) => {
      const t = (i - 50) / 240;
      return t > 0 && t < 0.4 ? (1.96 * t - 4.903 * t * t) * 100 : 0;
    });
    const j = measureFromSignal({ kind: 'jump' }, jump, { fps: 240, minFps: 120 });
    expect(j).toMatchObject({ kind: 'jump', value: expect.closeTo(19.6, 0) });
    const s = measureFromSignal({ kind: 'sprint', lines: [0, 10] }, [-1, 0.5, 4, 8, 11, 14], {
      fps: 60,
      minFps: 60,
    });
    // Crossings at frames 0 + 1/1.5 and 3 + 2/3: three frames at 60 fps.
    expect(s.value).toBe(0.05);
    expect(() => measureFromSignal({ kind: 'reps' }, [170, 80, 170], { fps: 30, minFps: 30 })).toThrow(
      /thresholds/,
    );
  });
});

describe('signal from pose landmarks', () => {
  const pose = (over: Record<number, Landmark>): Landmark[] =>
    Array.from({ length: 33 }, (_, i) => over[i] ?? { x: 0.5, y: 0.5, visibility: 0.9 });

  it('reads foot height, hip position and the best-seen joint angle, null when not visible', () => {
    const feet = pose({
      27: { x: 0.4, y: 0.9 },
      28: { x: 0.6, y: 0.9 },
      29: { x: 0.4, y: 0.92 },
      30: { x: 0.6, y: 0.92 },
    });
    expect(signalFromPose({ kind: 'jump' }, [feet, null])[0]).toBeCloseTo(0.09);
    expect(signalFromPose({ kind: 'jump' }, [feet, null])[1]).toBeNull();
    const hips = pose({ 23: { x: 0.3, y: 0.5 }, 24: { x: 0.34, y: 0.5 } });
    expect(signalFromPose({ kind: 'sprint' }, [hips])[0]).toBeCloseTo(0.32);
    // Right arm bent at 90°, left arm hidden: the right side is used.
    const arm = pose({
      11: { x: 0, y: 0, visibility: 0.1 },
      13: { x: 0, y: 0, visibility: 0.1 },
      15: { x: 0, y: 0, visibility: 0.1 },
      12: { x: 0.5, y: 0.3, visibility: 0.9 },
      14: { x: 0.5, y: 0.5, visibility: 0.9 },
      16: { x: 0.7, y: 0.5, visibility: 0.9 },
    });
    expect(signalFromPose({ kind: 'reps', joint: 'elbow' }, [arm])[0]).toBeCloseTo(90);
    const hidden = pose({ 12: { x: 0, y: 0, visibility: 0.1 }, 11: { x: 0, y: 0, visibility: 0.1 } });
    expect(signalFromPose({ kind: 'reps', joint: 'elbow' }, [hidden])[0]).toBeNull();
  });
});
