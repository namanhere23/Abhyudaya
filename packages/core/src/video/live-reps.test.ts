import { describe, expect, it } from 'vitest';
import { LiveRepSet } from './live-reps';
import { countReps } from './reps';

describe('live rep measurements', () => {
  it('preserves an exact minimum duration in fixed-rate web recordings', () => {
    const angles = Array.from({ length: 18 }, (_, i) => (i <= 2 || i === 17 ? 165 : 70));
    expect(countReps(angles, { low: 75, high: 120, fps: 30, minFps: 30, minRepMs: 500 }).count).toBe(1);
  });
  for (const [name, low, high] of [
    ['push-ups', 90, 150],
    ['partial curl-ups', 75, 120],
  ] as const) {
    it(`counts a completed ${name} cycle immediately and omits an unfinished one`, () => {
      const set = new LiveRepSet({ low, high, minRepMs: 400 });
      for (let i = 0; i <= 30; i++) set.add((i * 1000) / 30, i === 0 || i === 20 ? 165 : 65);
      expect(set.analysis.count).toBe(1);
      expect(set.frameRate).toBe(30);
      expect(set.analysis.reps[0]?.durationMs).toBe(667);
    });
  }
  it('splits a movement on lost visibility, delayed frames or a sampling interruption', () => {
    const set = new LiveRepSet({ low: 90, high: 150, minRepMs: 400 });
    for (const [t, v] of [
      [0, 165],
      [30, 80],
      [65, null],
      [98, 165],
      [132, 70],
      [800, 165],
      [790, 165],
    ] as const)
      set.add(t, v);
    expect(set.analysis.reps).toEqual([]);
    expect(set.samples).toHaveLength(6);
  });
});
