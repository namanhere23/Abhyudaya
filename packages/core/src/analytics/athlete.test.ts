import { describe, expect, it } from 'vitest';
import type { NormRow } from '../assessment/norms';
import {
  assessmentCycles,
  athleteAnalytics,
  duringExcludedInjury,
  type AnalyticsSettings,
  type AthleteFacts,
  type ResultFact,
} from './athlete';

const ages = [10.5, 11.5, 12.5, 13.5, 14.5, 15.5];
const norms: NormRow[] = [
  ...ages.map((age) => ({
    testCode: 'SPRINT_50M',
    sex: 'F',
    age,
    l: 1,
    m: 8.5,
    s: 0.06,
    n: 80,
    provisional: false,
  })),
  ...ages.map((age) => ({
    testCode: 'BROAD_JUMP',
    sex: 'F',
    age,
    l: 1,
    m: 170,
    s: 0.1,
    n: 80,
    provisional: false,
  })),
  ...ages.map((age) => ({
    testCode: 'HEIGHT',
    sex: 'F',
    age,
    l: 1,
    m: 150,
    s: 0.05,
    n: 30,
    provisional: true,
  })),
];
const settings: AnalyticsSettings = {
  norms,
  normVersion: 'test-v1',
  correlation: { default: 0.7 },
  compositeWeights: { default: { SPRINT_50M: 0.5, BROAD_JUMP: 0.5 } },
  thresholds: {
    ruleVersion: 'status-v1',
    decliningC: -1.5,
    decliningRci: -1.96,
    stalledC: -1.0,
    stalledPrevC: -0.5,
    watchLow: -1.0,
    watchHigh: -0.5,
    minAttendance: 0.6,
    minAssessments: 2,
    windowDays: 365,
    latestMaxAgeDays: 150,
    noImprovementDays: 180,
    rciThreshold: 1.96,
  },
  maturity: {
    ageMin: 8,
    ageMax: 18,
    errorYears: 0.5,
    ageAtPhv: { F: { early: 11, late: 12.6 }, M: { early: 13, late: 14.6 } },
  },
  injuryExcludedImpacts: ['modified', 'none'],
  cycleGapDays: 21,
  mappings: [
    {
      metricCode: 'speed',
      testCode: 'SPRINT_50M',
      weight: 0.6,
      sportCode: null,
      ageMin: 0,
      ageMax: 99,
      validFrom: '2020-01-01',
      validTo: null,
    },
    {
      metricCode: 'speed',
      testCode: 'SPRINT_30M',
      weight: 0.4,
      sportCode: null,
      ageMin: 0,
      ageMax: 99,
      validFrom: '2020-01-01',
      validTo: null,
    },
  ],
  metrics: [{ code: 'speed', minCoverage: 0.5 }],
  bands: [
    { min: 0, code: 'developing', en: 'Developing', hi: 'x' },
    { min: 50, code: 'strong', en: 'Strong', hi: 'x' },
  ],
  trendCycles: 3,
};
const dates = ['2025-01-10', '2025-03-21', '2025-05-30', '2025-08-08'];
const sprint = [8.2, 8.2, 8.5, 8.9];
const jump = [180, 180, 170, 155];
const result = (testCode: string, i: number, value: number, extra: Partial<ResultFact> = {}): ResultFact => ({
  id: `${testCode}-${i}`,
  testCode,
  measuredOn: dates[i]!,
  value,
  direction: testCode === 'SPRINT_50M' ? 'lower' : 'higher',
  typicalError: testCode === 'SPRINT_50M' ? 0.12 : 6,
  isGrowth: false,
  ...extra,
});
const facts = (over: Partial<AthleteFacts> = {}): AthleteFacts => ({
  athleteId: 'a1',
  sex: 'F',
  dateOfBirth: '2012-01-01',
  sportCode: 'ATHLETICS',
  results: [
    ...sprint.map((v, i) => result('SPRINT_50M', i, v)),
    ...jump.map((v, i) => result('BROAD_JUMP', i, v)),
  ],
  injuries: [],
  attendance: [],
  asOf: '2025-08-20',
  ...over,
});

describe('athlete analytics pipeline', () => {
  it('groups assessment dates into cycles and recognises excluded injury periods', () => {
    expect(assessmentCycles(['2025-01-10', '2025-01-12', '2025-03-21', '2025-01-10'], 21)).toEqual([
      { start: '2025-01-10', end: '2025-01-12' },
      { start: '2025-03-21', end: '2025-03-21' },
    ]);
    const inj = [
      {
        occurredOn: '2025-05-01',
        returnedOn: null,
        expectedReturnOn: '2025-06-15',
        trainingImpact: 'modified',
      },
    ];
    expect(duringExcludedInjury('2025-05-30', inj, ['modified'])).toBe(true);
    expect(duringExcludedInjury('2025-06-16', inj, ['modified'])).toBe(false);
    expect(duringExcludedInjury('2025-05-30', inj, ['none'])).toBe(false);
  });

  it('detects a stall over the last cycles and records why, with the rule version', () => {
    const out = athleteAnalytics(facts(), settings);
    expect(out.derived).toHaveLength(8);
    expect(out.derived.find((d) => d.resultId === 'SPRINT_50M-0')).toMatchObject({
      z: 0.5882,
      percentile: 72.2,
      normVersion: 'test-v1',
    });
    expect(out.progress.map((p) => p.status)).toEqual(['insufficient_data', 'on_track', 'watch', 'stalled']);
    const last = out.progress[3]!;
    expect(last.compositeC).toBeCloseTo(-1.166, 2);
    expect(last.reasons).toEqual(['composite_low', 'previous_cycle_low']);
    expect(last.cByTest.SPRINT_50M!.rci).toBeLessThan(-1.96);
    expect(last.inputs).toMatchObject({
      assessmentsInWindow: 4,
      daysSinceLatest: 12,
      statusDate: '2025-08-20',
    });
  });

  it('leaves results measured during a modified-training injury out of progress', () => {
    const injuries = [
      {
        occurredOn: '2025-08-01',
        returnedOn: null,
        expectedReturnOn: '2025-09-01',
        trainingImpact: 'modified',
      },
    ];
    const last = athleteAnalytics(facts({ injuries }), settings).progress[3]!;
    expect(last.status).not.toBe('stalled');
    expect(last.cByTest).toEqual({});
    expect(last.inputs.excludedForInjury).toEqual(['BROAD_JUMP-3', 'SPRINT_50M-3']);
  });

  it('says Insufficient data once the latest assessment is older than the limit', () => {
    const last = athleteAnalytics(facts({ asOf: '2026-01-15' }), settings).progress[3]!;
    expect(last).toMatchObject({ status: 'insufficient_data', reasons: ['latest_too_old'] });
  });

  it('scores the metrics per cycle with an explanation and a trend', () => {
    const out = athleteAnalytics(facts(), settings);
    expect(out.metrics.map((m) => m.asOf)).toEqual(dates);
    const last = out.metrics[3]!;
    expect(last).toMatchObject({ metricCode: 'speed', coverage: 0.6, band: 'developing' });
    expect(last.score).toBe(out.derived.find((d) => d.resultId === 'SPRINT_50M-3')!.percentile);
    expect(last.explanation).toMatchObject({
      missing: ['SPRINT_30M'],
      trend: { direction: 'down', reliable: true },
    });
  });

  it('estimates maturity from height and adjusts later percentiles for it', () => {
    const height = result('HEIGHT', 0, 180, {
      id: 'h0',
      direction: 'higher',
      typicalError: 0.5,
      isGrowth: true,
    });
    const out = athleteAnalytics(facts({ results: [...facts().results, height] }), settings);
    expect(out.maturity).toEqual([
      expect.objectContaining({ measuredOn: '2025-01-10', method: 'moore', category: 'early' }),
    ]);
    expect(out.derived.find((d) => d.resultId === 'SPRINT_50M-1')!.maturityAdjustedPercentile).not.toBeNull();
    expect(out.progress).toHaveLength(4);
  });
});
