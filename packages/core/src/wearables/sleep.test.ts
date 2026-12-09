import { describe, it, expect } from 'vitest';
import { sleepComparisons } from './sleep';
import { addDays, isoDate } from '../time';
describe('sleep and comparable assessments', () => {
  const rows = [1, 1, 2, 3, 4, 5, 6].map((value, i) => ({
    date: isoDate(addDays(new Date('2026-03-02'), 7 * i)),
    code: 'run',
    version: 'v1',
    method: 'electronic',
    unit: 's',
    value,
  }));
  const days = rows.map((row) => ({
    metric: 'sleepMinutes' as const,
    date: isoDate(addDays(new Date(row.date), -1)),
    value: 600 - 10 * row.value,
  }));
  it('uses tied ranks within a protocol and shows week sensitivity', () => {
    const [g] = sleepComparisons(days, rows, { pairs: 6, weeks: 6 });
    expect(g?.coefficient).toBeCloseTo(-1);
    expect(g?.sensitivity).toEqual([-1, -1]);
  });
  it('separates methods, withholds a small series and excludes same-day readings', () => {
    const [g, other] = sleepComparisons(
      [...days, { metric: 'sleepMinutes', date: rows[0]!.date, value: 100 }],
      [...rows.slice(0, 2), { ...rows[2]!, method: 'hand' }],
      { pairs: 6, weeks: 6 },
    );
    expect(g?.pairs).toHaveLength(2);
    expect(g?.coefficient).toBeNull();
    expect(other?.tests).toBe(1);
  });
});
