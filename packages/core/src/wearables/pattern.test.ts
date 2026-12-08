import { describe, expect, it } from 'vitest';
import { type DailyPoint, matchedSleepWeek, sleepPulsePattern } from './index';

const pair = (date: string, sleep: number, pulse: number): DailyPoint[] => [
  { date, metric: 'restingHr', value: pulse },
  { date, metric: 'sleepMinutes', value: sleep },
];
describe('observed personal patterns', () => {
  it('compares pulse across paired dates and excludes the selected day and incomplete pairs', () => {
    const points = [
      ...pair('2026-11-01', 390, 65),
      ...pair('2026-11-02', 420, 61),
      ...pair('2026-11-03', 450, 59),
      ...pair('2026-11-04', 460, 57),
      ...pair('2026-11-06', 200, 99),
      ...pair('2026-11-05', 370, 80).slice(1),
    ];
    expect(sleepPulsePattern(points, '2026-11-06', 4)).toEqual({
      boundary: 435,
      dailyChange: { days: 3, bpm: 2.7 },
      shorter: { days: 2, bpm: 63 },
      longer: { days: 2, bpm: 58 },
    });
  });
  it('withholds a comparison when similar sleep or sparse data leaves one side underrepresented', () => {
    expect(
      sleepPulsePattern([...pair('2026-11-01', 430, 60), ...pair('2026-11-02', 430, 65)], '2026-11-03', 2),
    ).toBeNull();
    expect(sleepPulsePattern([], '2026-11-03', 14)).toBeNull();
  });
  it('compares weekdays only when both weeks have sufficient coverage', () => {
    const points: DailyPoint[] = [1, 2, 3, 4].flatMap((day) =>
      [0, 7].map((offset) => ({
        date: '2026-11-' + String(day + offset).padStart(2, '0'),
        metric: 'sleepMinutes' as const,
        value: 400 + day + offset * 2,
      })),
    );
    points.push(
      { date: '2026-11-15', metric: 'sleepMinutes', value: 30 },
      { date: '2026-11-14', metric: 'sleepMinutes', value: 150 },
    );
    expect(matchedSleepWeek(points, '2026-11-15', { days: 28, minDays: 14 })).toEqual({
      minutes: 14,
      days: 4,
    });
    points[0]!.value = null;
    expect(matchedSleepWeek(points, '2026-11-15', { days: 28, minDays: 14 })).toBeNull();
  });
});
