import { describe, expect, it } from 'vitest';
import { goalProgress, suggestMilestones } from './index';

const sprint = {
  baselineValue: 8.2,
  targetValue: 7.6,
  direction: 'lower' as const,
  startOn: '2026-07-01',
  targetDate: '2027-07-01',
};

describe('goal progress', () => {
  it('measures the share of the way from baseline to target, for lower-is-better tests too', () => {
    const p = goalProgress(sprint, 7.9, '2027-01-01');
    expect(p.percent).toBe(50);
    expect(p.achieved).toBe(false);
    expect(p.expectedPercent).toBeCloseTo(50.4, 1);
    expect(p.onSchedule).toBe(true);
  });

  it('clamps to 0–100 and marks a goal achieved when the target is met', () => {
    expect(goalProgress(sprint, 8.6, '2026-08-01').percent).toBe(0);
    const done = goalProgress(sprint, 7.55, '2027-02-01');
    expect(done.percent).toBe(100);
    expect(done.achieved).toBe(true);
  });

  it('is behind schedule when progress trails elapsed time by more than the tolerance', () => {
    const p = goalProgress({ ...sprint, direction: 'lower' }, 8.1, '2027-05-01', 15);
    expect(p.percent).toBeCloseTo(16.7, 1);
    expect(p.onSchedule).toBe(false);
  });

  it('has no percentage without a current value or a baseline', () => {
    expect(goalProgress(sprint, null, '2027-01-01').percent).toBeNull();
    expect(goalProgress({ ...sprint, baselineValue: null }, 7.7, '2027-01-01')).toMatchObject({
      percent: null,
      achieved: false,
    });
    expect(goalProgress({ ...sprint, baselineValue: null }, 7.5, '2027-01-01').achieved).toBe(true);
  });
});

describe('milestones from the benchmark ladder', () => {
  const ladder = [
    { level: 'district', order: 1, value: 8.0 },
    { level: 'state', order: 2, value: 7.7 },
    { level: 'national', order: 3, value: 7.3 },
  ];
  it('puts each level between baseline and target on the way, dated in proportion to the distance', () => {
    const m = suggestMilestones(ladder, sprint);
    expect(m.map((x) => [x.level, x.targetValue, x.dueOn])).toEqual([
      ['district', 8.0, '2026-10-31'],
      ['state', 7.7, '2027-05-01'],
      ['target', 7.6, '2027-07-01'],
    ]);
  });

  it('skips levels already passed or beyond the target, for higher-is-better tests', () => {
    const jump = {
      baselineValue: 190,
      targetValue: 215,
      direction: 'higher' as const,
      startOn: '2026-01-01',
      targetDate: '2026-12-31',
    };
    const m = suggestMilestones(
      [
        { level: 'district', order: 1, value: 185 },
        { level: 'state', order: 2, value: 205 },
        { level: 'national', order: 3, value: 230 },
      ],
      jump,
    );
    expect(m.map((x) => x.level)).toEqual(['state', 'target']);
  });

  it('is just the target without a baseline', () => {
    expect(suggestMilestones(ladder, { ...sprint, baselineValue: null })).toEqual([
      { level: 'target', targetValue: 7.6, dueOn: '2027-07-01' },
    ]);
  });
});
