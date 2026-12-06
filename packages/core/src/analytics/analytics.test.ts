import { describe, expect, it } from 'vitest';
import { lmsZ, normalCdf, type NormRow } from '../assessment/norms';
import {
  ageCategoryAt,
  applicableMappings,
  bandFor,
  biologicalAge,
  chiSquarePValue,
  classifyStatus,
  compositeProgress,
  conditionalProgress,
  digitPreference,
  dqScore,
  estimateMaturity,
  evaluateCondition,
  fitLms,
  fitNorms,
  focusAreas,
  gapTo,
  goalWeights,
  identicalShare,
  metricScore,
  metricTrend,
  mirwaldOffset,
  mooreOffset,
  nextBenchmark,
  normalQuantileOf,
  normResult,
  projectTime,
  reliableChange,
  valueAtZ,
  zScore,
  type MetricMapping,
  type StatusInput,
  type StatusThresholds,
} from './index';

describe('norm-referenced scores (PRD §15.2)', () => {
  it('matches hand-computed LMS z-scores, including the L = 0 branch', () => {
    expect(lmsZ(220, -1, 200, 0.1)).toBeCloseTo(0.909091, 6);
    expect(lmsZ(220, 0, 200, 0.1)).toBeCloseTo(0.953102, 6);
    expect(lmsZ(180, 1, 200, 0.1)).toBeCloseTo(-1, 9);
  });

  it('Φ is accurate to better than 1e-6 against known values', () => {
    expect(normalCdf(0.953102)).toBeCloseTo(0.829731, 6);
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 6);
    expect(normalCdf(-1)).toBeCloseTo(0.158655, 6);
    expect(normalQuantileOf(0.975)).toBeCloseTo(1.959964, 6);
  });

  it('turns the scale round for timed tests and inverts back to the value', () => {
    const norm = { l: -0.8, m: 8.1, s: 0.07 };
    expect(zScore(norm, 7.6, 'lower')!).toBeGreaterThan(0);
    expect(zScore(norm, 7.6, 'lower')).toBeCloseTo(-zScore(norm, 7.6, 'higher')!, 12);
    for (const z of [-2, -0.5, 0, 1.28, 2.5])
      expect(zScore(norm, valueAtZ(norm, z, 'lower')!, 'lower')).toBeCloseTo(z, 9);
    expect(valueAtZ({ l: 0, m: 200, s: 0.1 }, 0.953102, 'higher')).toBeCloseTo(220, 3);
  });

  it('fits L, M and S: a lognormal sample gives L ≈ 0, a normal one L ≈ 1', () => {
    const qs = Array.from({ length: 400 }, (_, i) => normalQuantileOf((i + 0.5) / 400));
    const logn = fitLms(qs.map((z) => 100 * Math.exp(0.1 * z)))!;
    expect(Math.abs(logn.l)).toBeLessThan(0.15);
    expect(logn.m).toBeCloseTo(100, 0);
    expect(logn.s).toBeCloseTo(0.1, 2);
    const normal = fitLms(qs.map((z) => 50 + 5 * z))!;
    expect(Math.abs(normal.l - 1)).toBeLessThan(0.35);
    expect(normal.m).toBeCloseTo(50, 0);
    expect(fitLms([1, 2])).toBeNull();
  });

  it('fits a smooth table per age and labels bands below the minimum as provisional', () => {
    const samples = [];
    for (let a = 0; a < 600; a++) {
      const age = 9 + (a % 60) / 6; // 9.0 to 18.8
      const z = normalQuantileOf((((a * 37) % 600) + 0.5) / 600);
      samples.push({
        athleteId: `a${a}`,
        testCode: 'BROAD_JUMP',
        sex: 'M',
        age,
        value: (120 + 10 * (age - 9)) * Math.exp(0.12 * z),
      });
    }
    const rows = fitNorms(samples, { minNFinal: 80 });
    expect(rows.map((r) => r.age)).toEqual([9.5, 10.5, 11.5, 12.5, 13.5, 14.5, 15.5, 16.5, 17.5, 18.5]);
    expect(rows.every((r) => r.provisional && r.n === 60)).toBe(true);
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.m).toBeGreaterThan(rows[i - 1]!.m);
    expect(rows[4]!.m).toBeCloseTo(165, -1);
    expect(fitNorms(samples, { minNFinal: 50 }).some((r) => r.provisional)).toBe(false);
  });

  it('agrees with an independent computation within 0.1 percentile point on 10,000 random cases', () => {
    let seed = 42;
    const rand = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
    // A high-precision Φ by series, independent of the shipped approximation.
    const phi = (z: number) => {
      let sum = 0;
      let term = z;
      for (let n = 0; n < 200; n++) {
        sum += term / (2 * n + 1);
        term *= (-z * z) / 2 / (n + 1);
      }
      return 0.5 + sum / Math.sqrt(2 * Math.PI);
    };
    const rows: NormRow[] = JSON.parse(
      JSON.stringify(
        [9.5, 10.5, 11.5, 12.5].map((age, i) => ({
          testCode: 'T',
          sex: 'F',
          age,
          l: -1 + i * 0.6,
          m: 100 + i * 8,
          s: 0.08 + i * 0.01,
          n: 60,
          provisional: false,
        })),
      ),
    );
    let worst = 0;
    for (let i = 0; i < 10_000; i++) {
      const age = 9 + rand() * 4;
      const value = 60 + rand() * 90;
      const dir = rand() < 0.5 ? 'higher' : 'lower';
      const device = normResult(rows, 'T', 'F', age, value, dir)!;
      // Server-style: interpolate by hand, then z and Φ independently.
      const k = Math.min(2, Math.max(0, Math.floor(age - 9.5)));
      const a = rows[k]!;
      const b = rows[k + 1]!;
      const f = Math.min(1, Math.max(0, (age - a.age) / (b.age - a.age)));
      const [l, m, s] = [a.l + (b.l - a.l) * f, a.m + (b.m - a.m) * f, a.s + (b.s - a.s) * f];
      const z = (((value / m) ** l - 1) / (l * s)) * (dir === 'lower' ? -1 : 1);
      worst = Math.max(worst, Math.abs(device.percentile - 100 * phi(z)));
    }
    expect(worst).toBeLessThanOrEqual(0.1);
  });
});

describe('conditional progress and reliable change (PRD §15.3)', () => {
  it('matches hand-computed c and RCI', () => {
    expect(conditionalProgress(1.0, 0.5, 0.7)).toBeCloseTo(-0.280056, 6);
    expect(reliableChange(8.0, 7.7, 0.12, 'lower')).toBeCloseTo(1.767767, 6);
    expect(reliableChange(180, 174, 6, 'higher')).toBeCloseTo(-0.707107, 6);
    expect(() => conditionalProgress(0, 0, 1)).toThrow(RangeError);
  });

  it('weights the composite over the goal tests measured and carries its uncertainty', () => {
    const w = goalWeights({ default: { A: 0.5, B: 0.3, C: 0.2 }, HOCKEY: { A: 1 } }, 'ATHLETICS');
    expect(compositeProgress({ A: -1.2, B: -0.6 }, w)).toEqual({
      c: -0.975,
      se: 0.729,
      weights: { A: 0.625, B: 0.375 },
    });
    expect(goalWeights({ default: { A: 1 }, HOCKEY: { B: 1 } }, 'HOCKEY')).toEqual({ B: 1 });
    expect(compositeProgress({ D: 1 }, w)).toBeNull();
  });
});

describe('status classification follows PRD §15.4 row by row', () => {
  const t: StatusThresholds = {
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
  };
  const base: StatusInput = {
    assessmentsInWindow: 4,
    daysSinceLatest: 20,
    compositeC: 0.2,
    previousC: 0.1,
    latestRci: { SPRINT_50M: 0.4 },
    reliableImprovementRecently: true,
    attendance: 0.9,
  };
  const status = (over: Partial<StatusInput>) => classifyStatus({ ...base, ...over }, t);

  it('Insufficient data: fewer than 2 assessments in 12 months, or the latest older than 150 days', () => {
    expect(status({ assessmentsInWindow: 1 })).toMatchObject({
      status: 'insufficient_data',
      reasons: ['too_few_assessments'],
    });
    expect(status({ daysSinceLatest: 151 })).toMatchObject({
      status: 'insufficient_data',
      reasons: ['latest_too_old'],
    });
    expect(status({ daysSinceLatest: 150 }).status).toBe('on_track');
    expect(status({ compositeC: null }).status).toBe('insufficient_data');
  });

  it('Declining: composite c ≤ −1.5 with a reliable fall on a goal test', () => {
    expect(status({ compositeC: -1.5, latestRci: { A: -1.96 } })).toMatchObject({
      status: 'declining',
      ruleVersion: 'status-v1',
    });
    // Without a reliable fall (e.g. the fall was during an injury and excluded) it is not Declining.
    expect(status({ compositeC: -1.6, latestRci: { A: -1.0 }, previousC: 0 }).status).toBe('watch');
  });

  it('Stalled: c ≤ −1.0 and (previous c ≤ −0.5 or no reliable improvement in 6 months), attendance ≥ 60%', () => {
    expect(status({ compositeC: -1.0, previousC: -0.5 })).toMatchObject({
      status: 'stalled',
      reasons: ['composite_low', 'previous_cycle_low'],
    });
    expect(status({ compositeC: -1.2, previousC: 0.3, reliableImprovementRecently: false })).toMatchObject({
      status: 'stalled',
      reasons: ['composite_low', 'no_reliable_improvement'],
    });
    expect(status({ compositeC: -1.2, previousC: -0.8, attendance: 0.6 }).status).toBe('stalled');
    // Below 60% attendance an absence alert is raised instead of a stall.
    expect(status({ compositeC: -1.2, previousC: -0.8, attendance: 0.59 })).toMatchObject({
      status: 'watch',
      reasons: ['composite_low', 'previous_cycle_low', 'low_attendance'],
    });
  });

  it('Watch: c between −1.0 and −0.5, or a reliable fall on a single goal test', () => {
    expect(status({ compositeC: -0.5 })).toMatchObject({ status: 'watch', reasons: ['composite_watch'] });
    expect(status({ compositeC: -0.99 }).status).toBe('watch');
    expect(status({ compositeC: 0.4, latestRci: { A: -2.1, B: 0.5 } })).toMatchObject({
      status: 'watch',
      reasons: ['single_reliable_fall'],
    });
  });

  it('On track: everything else', () => {
    expect(status({})).toEqual({ status: 'on_track', reasons: [], ruleVersion: 'status-v1' });
    expect(status({ compositeC: -0.49 }).status).toBe('on_track');
  });
});

describe('performance metric engine', () => {
  const map = (testCode: string, weight: number, over: Partial<MetricMapping> = {}): MetricMapping => ({
    metricCode: 'speed',
    testCode,
    weight,
    sportCode: null,
    ageMin: 0,
    ageMax: 99,
    validFrom: '2020-01-01',
    validTo: null,
    ...over,
  });
  const bands = [
    { min: 0, code: 'developing', en: 'Developing', hi: 'विकासशील' },
    { min: 50, code: 'strong', en: 'Strong', hi: 'मज़बूत' },
  ];
  const input = (testCode: string, percentile: number, measuredOn = '2026-10-01') => ({
    testCode,
    resultId: `${testCode}-${measuredOn}`,
    value: 1,
    percentile,
    measuredOn,
    provisional: false,
    normVersion: 'n1',
  });

  it('re-normalises the weights when a mapped test is missing and lists every input in the explanation', () => {
    const m = [map('SPRINT_50M', 0.6), map('SPRINT_30M', 0.4)];
    const s = metricScore('speed', m, [input('SPRINT_50M', 70)], { minCoverage: 0.5, bands });
    expect(s).toMatchObject({ score: 70, coverage: 0.6, band: 'strong' });
    expect(s.explanation.inputs).toEqual([
      expect.objectContaining({ testCode: 'SPRINT_50M', weight: 0.6, share: 1, percentile: 70 }),
    ]);
    expect(s.explanation.missing).toEqual(['SPRINT_30M']);
    const both = metricScore('speed', m, [input('SPRINT_50M', 70), input('SPRINT_30M', 40)], {
      minCoverage: 0.5,
      bands,
    });
    expect(both.score).toBe(58);
  });

  it('withholds the score below the minimum coverage, and uses the latest result per test', () => {
    const m = [map('SPRINT_50M', 0.6), map('SPRINT_30M', 0.4)];
    expect(metricScore('speed', m, [input('SPRINT_30M', 40)], { minCoverage: 0.5, bands })).toMatchObject({
      score: null,
      coverage: 0.4,
      band: null,
    });
    const s = metricScore(
      'speed',
      m,
      [input('SPRINT_50M', 20, '2026-01-01'), input('SPRINT_50M', 80, '2026-06-01')],
      { minCoverage: 0.5, bands },
    );
    expect(s.score).toBe(80);
  });

  it('changes the score when the configured weights change, with no code change', () => {
    const inputs = [input('SPRINT_50M', 70), input('SPRINT_30M', 40)];
    const a = metricScore('speed', [map('SPRINT_50M', 0.6), map('SPRINT_30M', 0.4)], inputs, {
      minCoverage: 0.5,
      bands,
    });
    const b = metricScore('speed', [map('SPRINT_50M', 0.2), map('SPRINT_30M', 0.8)], inputs, {
      minCoverage: 0.5,
      bands,
    });
    expect([a.score, b.score]).toEqual([58, 46]);
  });

  it('applies mappings by sport, age and validity date; a sport mapping replaces the general one', () => {
    const all = [
      map('RUN_600M', 0.6, { ageMax: 13.99, metricCode: 'endurance' }),
      map('RUN_800M', 0.6, { ageMin: 14, metricCode: 'endurance' }),
      map('YOYO_IR1', 0.25, { metricCode: 'endurance' }),
      map('YOYO_IR1', 0.5, { metricCode: 'endurance', sportCode: 'HOCKEY' }),
      map('CURL_UPS', 0.15, { metricCode: 'endurance', validTo: '2025-12-31' }),
    ];
    const got = applicableMappings(all, 'endurance', { sportCode: 'HOCKEY', age: 12.4, on: '2026-06-01' });
    expect(got.map((m) => [m.testCode, m.weight])).toEqual([
      ['RUN_600M', 0.6],
      ['YOYO_IR1', 0.5],
    ]);
  });

  it('bands scores and reports the trend as reliable only when a contributing test changed reliably', () => {
    expect(bandFor(49.9, bands)?.code).toBe('developing');
    const series = [
      { asOf: '2026-01-01', score: 40 },
      { asOf: '2026-04-01', score: 45 },
      { asOf: '2026-07-01', score: 52 },
      { asOf: '2026-10-01', score: null },
    ];
    expect(metricTrend(series, 3, true, false)).toMatchObject({ direction: 'up', reliable: true, cycles: 3 });
    expect(metricTrend(series, 3, false, false).direction).toBe('flat');
    expect(metricTrend(series.slice(0, 1), 3, true, true).slopePerYear).toBeNull();
  });
});

describe('benchmarks, gaps and focus areas (PRD §15.5)', () => {
  const levels = [
    { level: 'district', order: 1, value: 7.6, source: 'p75' },
    { level: 'state', order: 2, value: 7.2, source: 'p90' },
  ];
  it('finds the next level, the gap in units and percent, and the projected time', () => {
    expect(ageCategoryAt(13.9, [12, 14, 16])).toBe('U14');
    expect(ageCategoryAt(22, [12, 14, 16])).toBe('OPEN');
    const next = nextBenchmark(7.4, levels, 'lower')!;
    expect(next.level).toBe('state');
    expect(gapTo(7.4, next, 'lower')).toEqual({ level: 'state', target: 7.2, units: 0.2, percent: 2.8 });
    expect(nextBenchmark(7.1, levels, 'lower')).toBeNull();
    const opts = { spread: 0.25, stallC: -1, maxYears: 10 };
    expect(projectTime(0.2, 0.1, 0.3, opts).years).toEqual({ low: 1.6, mid: 2, high: 2.7 });
    expect(projectTime(0.2, 0.1, -1.2, opts).years).toBeNull();
    expect(projectTime(0.2, 0, null, opts).years).toBeNull();
  });

  it('names the facts that triggered each focus area', () => {
    const rules = [
      {
        code: 'LOWER_POWER_ACCEL',
        sportCode: 'ATHLETICS',
        condition: {
          all: [
            { fact: 'metric.strength_power.score', op: '<' as const, value: 40 },
            { fact: 'metric.speed.score', op: '<' as const, value: 50 },
          ],
        },
        focusEn: 'Lower-body power and acceleration work',
        focusHi: 'x',
        rationale: 'r',
      },
      {
        code: 'AEROBIC',
        sportCode: null,
        condition: { fact: 'metric.endurance.score', op: '<' as const, value: 35 },
        focusEn: 'Aerobic base',
        focusHi: 'x',
        rationale: 'r',
      },
    ];
    const facts = {
      'metric.strength_power.score': 31,
      'metric.speed.score': 44,
      'metric.endurance.score': null,
    };
    const got = focusAreas(rules, 'ATHLETICS', facts);
    expect(got).toHaveLength(1);
    expect(got[0]!.triggeredBy).toEqual([
      { fact: 'metric.strength_power.score', op: '<', threshold: 40, actual: 31 },
      { fact: 'metric.speed.score', op: '<', threshold: 50, actual: 44 },
    ]);
    expect(focusAreas(rules, 'HOCKEY', facts)).toEqual([]);
    expect(
      evaluateCondition(
        {
          any: [
            { fact: 'x', op: '>', value: 1 },
            { fact: 'y', op: '==', value: 'a' },
          ],
        },
        { x: 0, y: 'a' },
      ),
    ).toHaveLength(1);
  });
});

describe('maturity and relative age (PRD §15.7)', () => {
  const cfg = {
    ageMin: 8,
    ageMax: 18,
    errorYears: 0.5,
    ageAtPhv: { F: { early: 11.0, late: 12.6 }, M: { early: 13.0, late: 14.6 } },
  };
  it('matches the Mirwald and Moore equations hand-computed from the published coefficients', () => {
    expect(mirwaldOffset({ sex: 'M', age: 13, height: 155, sittingHeight: 80, weight: 45 })).toBeCloseTo(
      -1.062566,
      5,
    );
    expect(mirwaldOffset({ sex: 'F', age: 12, height: 150, sittingHeight: 78, weight: 40 })).toBeCloseTo(
      -0.175466,
      5,
    );
    expect(mooreOffset({ sex: 'M', age: 13, height: 155 })).toBeCloseTo(-0.721008, 5);
    expect(mooreOffset({ sex: 'F', age: 12, height: 150 })).toBeCloseTo(-0.107373, 5);
  });

  it('categorises, carries the error range and hides estimates outside the validated ages', () => {
    expect(estimateMaturity({ sex: 'M', age: 13, height: 155, sittingHeight: 80, weight: 45 }, cfg)).toEqual({
      offsetYears: -1.06,
      errorYears: 0.5,
      method: 'mirwald',
      ageAtPhv: 14.06,
      category: 'on_time',
    });
    expect(estimateMaturity({ sex: 'F', age: 12, height: 150 }, cfg)).toMatchObject({
      method: 'moore',
      category: 'on_time',
    });
    expect(estimateMaturity({ sex: 'F', age: 12, height: 175 }, cfg)!.category).toBe('early');
    expect(estimateMaturity({ sex: 'M', age: 19, height: 175 }, cfg)).toBeNull();
    expect(biologicalAge(-1.06, 'M', cfg)).toBe(12.74);
  });
});

describe('data quality (PRD §15.10)', () => {
  it('computes chi-square p-values and flags digit preference', () => {
    expect(chiSquarePValue(16.919, 9)).toBeCloseTo(0.05, 4);
    expect(chiSquarePValue(21.666, 9)).toBeCloseTo(0.01, 4);
    const rounded = Array.from({ length: 100 }, (_, i) => 150 + (i % 10) * 5); // every value ends in 0 or 5
    expect(digitPreference(rounded, 0)!.pValue).toBeLessThan(1e-10);
    const even = Array.from({ length: 100 }, (_, i) => 150 + i);
    expect(digitPreference(even, 0)).toMatchObject({ chiSquare: 0, pValue: 1 });
    expect(
      digitPreference(
        even.map((v) => v / 100),
        2,
      )!.pValue,
    ).toBe(1);
    expect(digitPreference(even.slice(0, 20), 0)).toBeNull();
  });

  it('finds identical-value patterns and weights the Institution DQ score from config', () => {
    expect(identicalShare([180, 180, 180, 175])).toEqual({ share: 0.75, value: 180 });
    expect(
      dqScore(
        { completeness: 1, timeliness: 0.8, validity: 0.9, verification: 0.5 },
        { completeness: 0.3, timeliness: 0.25, validity: 0.25, verification: 0.2 },
      ),
    ).toEqual({
      score: 82.5,
      components: { completeness: 100, timeliness: 80, validity: 90, verification: 50 },
    });
  });
});
