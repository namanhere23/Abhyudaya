import { describe, expect, it } from 'vitest';
import { resolveBattery, type BatteryCandidate } from './battery';
import { lmsZ, normalCdf, normAt, percentileOf, type NormRow } from './norms';
import { dueStatus } from './schedule';
import {
  adjustForMethod,
  resultFeedback,
  usableForSelection,
  type FeedbackSettings,
  type FeedbackTest,
} from './validation';

const HOCKEY = 'sport-hockey';
const ATHLETICS = 'sport-athletics';
const battery = (over: Partial<BatteryCandidate> & { code: string }): BatteryCandidate => ({
  id: over.code,
  sportId: null,
  sex: null,
  ageMin: 0,
  ageMax: 99,
  priority: 0,
  active: true,
  ...over,
});
// Shaped like the reference seed: general batteries, then sport batteries at a higher priority.
const BATTERIES = [
  battery({ code: 'SGB_JUNIOR', ageMin: 9, ageMax: 13.99 }),
  battery({ code: 'SGB_SENIOR', ageMin: 14, ageMax: 99 }),
  battery({ code: 'ATH_JUNIOR', sportId: ATHLETICS, ageMin: 9, ageMax: 13.99, priority: 10 }),
  battery({ code: 'HOCKEY_U14', sportId: HOCKEY, ageMin: 9, ageMax: 13.99, priority: 10 }),
  battery({ code: 'HOCKEY_U14_GIRLS', sportId: HOCKEY, sex: 'F', ageMin: 9, ageMax: 13.99, priority: 10 }),
  battery({ code: 'OLD', sportId: HOCKEY, ageMin: 9, ageMax: 13.99, priority: 50, active: false }),
];

describe('battery resolution', () => {
  it('resolves a U14 girl in hockey to the configured girls’ hockey battery', () => {
    expect(resolveBattery(BATTERIES, { age: 12.4, sex: 'F', sportId: HOCKEY })?.code).toBe(
      'HOCKEY_U14_GIRLS',
    );
    expect(resolveBattery(BATTERIES, { age: 12.4, sex: 'M', sportId: HOCKEY })?.code).toBe('HOCKEY_U14');
  });

  it('falls back to the state general battery for a sport without its own, by age band', () => {
    expect(resolveBattery(BATTERIES, { age: 11, sex: 'M', sportId: 'kabaddi' })?.code).toBe('SGB_JUNIOR');
    expect(resolveBattery(BATTERIES, { age: 13.99, sex: 'M', sportId: null })?.code).toBe('SGB_JUNIOR');
    expect(resolveBattery(BATTERIES, { age: 14, sex: 'M', sportId: HOCKEY })?.code).toBe('SGB_SENIOR');
    expect(resolveBattery(BATTERIES, { age: 7, sex: 'M', sportId: HOCKEY })).toBeNull();
  });
});

const SPRINT: FeedbackTest = {
  testCode: 'SPRINT_50M',
  direction: 'lower',
  decimals: 2,
  typicalError: 0.1,
  plausibility: [
    { sex: ['F'], ageMin: 9, ageMax: 14, min: 7, max: 13 },
    { sex: ['M'], ageMin: 9, ageMax: 14, min: 6.5, max: 12.5 },
  ],
};
const JUMP: FeedbackTest = {
  testCode: 'BROAD_JUMP',
  direction: 'higher',
  decimals: 0,
  typicalError: 5,
  plausibility: [{ ageMin: 9, ageMax: 99, min: 80, max: 330 }],
};
const SETTINGS: FeedbackSettings = {
  outlierTypicalErrors: 3,
  exceptionalPercentile: 99,
  handTiming: { SPRINT_50M: 0.24 },
};
const feedback = (over: Partial<Parameters<typeof resultFeedback>[0]> = {}) =>
  resultFeedback({
    test: SPRINT,
    value: 8.5,
    method: 'electronic',
    age: 12,
    sex: 'F',
    previous: null,
    norms: [],
    settings: SETTINGS,
    ...over,
  });

describe('result validation and feedback', () => {
  it('adds the configured correction to hand-timed results only', () => {
    expect(adjustForMethod(8.1, 'hand_timed', 'SPRINT_50M', { SPRINT_50M: 0.24 })).toBe(8.34);
    expect(adjustForMethod(8.1, 'electronic', 'SPRINT_50M', { SPRINT_50M: 0.24 })).toBe(8.1);
    expect(adjustForMethod(8.1, 'hand_timed', 'SPRINT_30M', { SPRINT_50M: 0.24 })).toBe(8.1);
  });

  it('checks plausibility against the band for the athlete’s age and sex', () => {
    expect(feedback({ value: 6.8, sex: 'F' }).implausible).toBe(true); // girls' band starts at 7.0
    expect(feedback({ value: 6.8, sex: 'M' }).implausible).toBe(false);
    expect(feedback({ value: 6.8, sex: 'M', age: 15 }).band).toBeNull(); // no band: nothing to check
    expect(feedback({ value: 6.8, sex: 'F' }).needsConfirmation).toBe(true);
  });

  it('asks for a re-check when the change from the last result is more than 3 typical errors', () => {
    const within = feedback({ value: 8.2, previous: 8.5 }); // 0.3 s faster = 3 TE: allowed
    expect(within).toMatchObject({ change: 0.3, changeTypicalErrors: 3, bigChange: false });
    const beyond = feedback({ value: 8.15, previous: 8.5 });
    expect(beyond).toMatchObject({
      change: 0.35,
      changeTypicalErrors: 3.5,
      bigChange: true,
      needsConfirmation: true,
    });
    // Better is positive whichever way the test runs.
    expect(feedback({ test: JUMP, value: 190, previous: 180 }).change).toBe(10);
    expect(feedback({ value: 8.7, previous: 8.5 }).change).toBe(-0.2);
  });

  it('compares a hand-timed result on the electronic scale', () => {
    const f = feedback({ value: 8.3, method: 'hand_timed', previous: 8.5 });
    expect(f.adjustedValue).toBe(8.54);
    expect(f.change).toBe(-0.04);
  });

  it('gives a percentile from cached norms, and holds an exceptional result', () => {
    const norms: NormRow[] = [
      { testCode: 'BROAD_JUMP', sex: 'M', age: 12, l: 1, m: 170, s: 0.1, n: 400, provisional: false },
      { testCode: 'BROAD_JUMP', sex: 'M', age: 13, l: 1, m: 180, s: 0.1, n: 400, provisional: true },
    ];
    const median = feedback({ test: JUMP, value: 175, sex: 'M', age: 12.5, norms });
    expect(median).toMatchObject({ percentile: 50, provisionalNorm: true, exceptional: false });
    const top = feedback({ test: JUMP, value: 225, sex: 'M', age: 12, norms }); // z = 3.2
    expect(top.percentile).toBeGreaterThan(99);
    expect(top.exceptional).toBe(true);
    expect(feedback({ test: JUMP, value: 175, sex: 'F', age: 12, norms }).percentile).toBeNull();
  });

  it('treats a value past the configured threshold as exceptional without norms', () => {
    const settings = { ...SETTINGS, exceptionalValues: { SPRINT_50M: 7.0 } };
    expect(feedback({ value: 7.0, sex: 'M', settings }).exceptional).toBe(true);
    expect(feedback({ value: 7.1, sex: 'M', settings }).exceptional).toBe(false);
    // An implausible value is a typing error until confirmed, not an exceptional athlete.
    expect(feedback({ value: 6.0, sex: 'M', settings }).exceptional).toBe(false);
  });
});

describe('selection use', () => {
  it('keeps an exceptional result out of selection until it is verified', () => {
    const r = { status: 'valid', exceptional: true };
    expect(usableForSelection({ ...r, verification: 'evidence_attached' })).toBe(false);
    expect(usableForSelection({ ...r, verification: 'rejected' })).toBe(false);
    expect(usableForSelection({ ...r, verification: 'verified' })).toBe(true);
    expect(usableForSelection({ ...r, exceptional: false, verification: 'unverified' })).toBe(true);
    expect(usableForSelection({ status: 'absent', exceptional: false, verification: 'unverified' })).toBe(
      false,
    );
  });
});

describe('LMS norms', () => {
  it('computes z-scores and percentiles, turning timed tests round', () => {
    expect(lmsZ(170, 1, 170, 0.1)).toBe(0);
    expect(lmsZ(187, 1, 170, 0.1)).toBeCloseTo(1, 6);
    expect(lmsZ(170 * Math.E ** 0.1, 0, 170, 0.1)).toBeCloseTo(1, 6);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 3);
    expect(percentileOf({ l: 1, m: 9, s: 0.1 }, 8.1, 'lower')).toBeCloseTo(84.1, 1);
  });

  it('interpolates between ages and refuses ages far outside the table', () => {
    const rows: NormRow[] = [
      { testCode: 'T', sex: 'F', age: 10, l: 1, m: 100, s: 0.1, n: 60, provisional: false },
      { testCode: 'T', sex: 'F', age: 12, l: 1, m: 120, s: 0.1, n: 60, provisional: false },
    ];
    expect(normAt(rows, 'T', 'F', 11)?.m).toBe(110);
    expect(normAt(rows, 'T', 'F', 12.4)?.m).toBe(120);
    expect(normAt(rows, 'T', 'F', 13)).toBeNull();
    expect(normAt(rows, 'T', 'M', 11)).toBeNull();
  });
});

describe('assessment schedule', () => {
  const interval = { min: 56, max: 84 };
  it('is not due inside the interval, due in the window, overdue after it, and alerts after 100 days', () => {
    expect(dueStatus(null, '2026-12-07', interval, 100)).toMatchObject({
      state: 'never',
      dueFrom: '2026-12-07',
    });
    expect(dueStatus('2026-11-01', '2026-12-07', interval, 100)).toMatchObject({
      state: 'not_due',
      daysSince: 36,
      dueFrom: '2026-12-27',
    });
    expect(dueStatus('2026-10-12', '2026-12-07', interval, 100).state).toBe('due'); // day 56
    expect(dueStatus('2026-09-14', '2026-12-07', interval, 100).state).toBe('due'); // day 84
    expect(dueStatus('2026-09-13', '2026-12-07', interval, 100)).toMatchObject({
      state: 'overdue',
      alert: false,
    });
    expect(dueStatus('2026-08-28', '2026-12-07', interval, 100)).toMatchObject({
      daysSince: 101,
      alert: true,
    });
  });
});
