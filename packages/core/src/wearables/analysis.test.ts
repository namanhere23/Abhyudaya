import { describe, expect, it } from 'vitest';
import { analyzeWearables, wearableBatch } from './index';
describe('wearable evidence', () => {
  const config = { days: 28, minDays: 14, minCell: 5 };
  const day = (n: number) => '2026-10-' + String(n).padStart(2, '0');
  const points = [54, 56, 55, 58, 57, 53, 59, 55, 54, 58, 56, 57, 54, 58, 56, 55, 59, 53, 58, 55, 56, 61].map(
    (value, i) => ({ date: day(i + 1), metric: 'restingHr' as const, value }),
  );
  it('excludes the comparison day and future readings from the baseline', () => {
    const [hr] = analyzeWearables(points, day(22), config);
    expect(hr).toMatchObject({ baseline: 56, delta: 5, days: 21, current: 61 });
    expect(hr!.standardized).toBeCloseTo(1.68623);
    expect(analyzeWearables(points, day(1), config)[0]!.baseline).toBeNull();
  });
  it('preserves missingness and zero spread', () => {
    expect(analyzeWearables(points, day(23), config)[0]!.current).toBeNull();
    expect(
      analyzeWearables(
        points.map((p) => ({ ...p, value: 60 })),
        day(22),
        config,
      )[0]!.standardized,
    ).toBeNull();
  });
  it('rejects incompatible daily units and impossible sleep duration', () => {
    expect(
      wearableBatch.safeParse({
        readings: [{ date: day(1), metric: 'sleepMinutes', value: 1441, revision: 1 }],
      }).success,
    ).toBe(false);
  });
});
