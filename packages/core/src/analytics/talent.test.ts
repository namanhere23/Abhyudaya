import { describe, expect, it } from 'vitest';
import type { NormRow } from '../assessment/norms';
import {
  cohortFlags,
  makeup,
  maskedCodes,
  meritRanks,
  talentSignal,
  trialScore,
  type CohortEntry,
  type TalentFacts,
  type TalentSignalSettings,
} from './talent';

const W = { performance: 0.4, progress: 0.3, competition: 0.3 };
const RULES = {
  lowerBoundPercentile: 85,
  fastLearnerTrainingAgeYears: 2,
  fastLearnerTopPercent: 10,
  lateDeveloperYears: 1,
  lateDeveloperPercentile: 75,
  bootstrapSamples: 200,
};
const S: TalentSignalSettings = {
  progressCycles: 3,
  intervalLevel: 0.9,
  cohortMinSize: 8,
  ageBandYears: 2,
  seed: 7,
};

const facts = (over: Partial<TalentFacts> = {}): TalentFacts => ({
  athleteId: 'a1',
  sportId: 'ath',
  sex: 'F',
  ageYears: 14.2,
  tests: [
    { testCode: 'SPRINT_30M', percentile: 80, maturityAdjustedPercentile: 90, zError: 0.2 },
    { testCode: 'SBJ', percentile: 70, maturityAdjustedPercentile: null, zError: 0.2 },
  ],
  cycleCs: [0.1, 0.5, 0.5, 0.5],
  competitions: [
    { percentile: 90, weight: 1 },
    { percentile: 10, weight: 0 },
  ],
  maturityOffset: -1,
  maturityCategory: 'on_time',
  trainingAgeYears: 3,
  relativeAgeQuarter: 2,
  ...over,
});

describe('talent signal', () => {
  it('blends maturity-adjusted performance, progress over the last cycles and weighted competitions', () => {
    const s = talentSignal(facts(), W, RULES, S)!;
    // performance (90 + 70) / 2; progress Φ(0.5) of the last three cycles; the 0-weight result is left out.
    expect(s.components).toEqual({ performance: 80, progress: 69.1, competition: 90 });
    expect(s.signal).toBeCloseTo(0.4 * 80 + 0.3 * 69.15 + 0.3 * 90, 0);
    expect(s.lower).toBeLessThan(s.signal);
    expect(s.upper).toBeGreaterThan(s.signal);
  });

  it('renormalises the weights over the components present, and needs a goal test', () => {
    const s = talentSignal(facts({ cycleCs: [], competitions: [] }), W, RULES, S)!;
    expect(s.signal).toBe(80);
    expect(talentSignal(facts({ tests: [] }), W, RULES, S)).toBeNull();
  });

  it('gives the same interval for the same athlete and seed, and a wider one with more measurement error', () => {
    const a = talentSignal(facts(), W, RULES, S)!;
    expect(talentSignal(facts(), W, RULES, S)).toEqual(a);
    const noisy = talentSignal(
      facts({ tests: facts().tests.map((t) => ({ ...t, zError: 0.6 })) }),
      W,
      RULES,
      S,
    )!;
    expect(noisy.upper - noisy.lower).toBeGreaterThan(a.upper - a.lower);
  });
});

describe('cohort flags', () => {
  const entry = (
    i: number,
    over: Partial<CohortEntry> = {},
    sig: Partial<CohortEntry['signal']> = {},
  ): CohortEntry => ({
    athleteId: `a${i}`,
    sportId: 'ath',
    sex: 'F',
    ageYears: 14.5,
    trainingAgeYears: 4,
    maturityOffset: 0,
    signal: {
      signal: 40 + i,
      lower: 35 + i,
      upper: 45 + i,
      components: { performance: 50, progress: 50, competition: null },
      ...sig,
    },
    ...over,
  });

  it('flags a lower bound at or above the cohort P85, and nothing in a cohort too small to compare', () => {
    const cohort = Array.from({ length: 9 }, (_, i) => entry(i));
    cohort.push(entry(20, {}, { signal: 90, lower: 80, upper: 95 }));
    const flags = cohortFlags(cohort, RULES, S);
    expect(flags.get('a20')).toEqual(['high_signal']);
    expect(flags.get('a1')).toEqual([]);
    const small = cohortFlags(cohort.slice(0, 5).concat(entry(20, {}, { lower: 80 })), RULES, S);
    expect(small.get('a20')).toEqual([]);
  });

  it('flags a fast learner only with a short training age and top progress', () => {
    const cohort = Array.from({ length: 9 }, (_, i) => entry(i));
    const top = { components: { performance: 50, progress: 95, competition: null } };
    cohort.push(entry(30, { trainingAgeYears: 1 }, top), entry(31, { trainingAgeYears: 5 }, top));
    const flags = cohortFlags(cohort, RULES, S);
    expect(flags.get('a30')).toContain('fast_learner');
    expect(flags.get('a31')).not.toContain('fast_learner');
  });

  it('flags a late developer: maturity a year behind the cohort and a maturity-adjusted percentile of 75+', () => {
    const cohort = Array.from({ length: 9 }, (_, i) => entry(i, { maturityOffset: 0.2 }));
    const strong = { components: { performance: 80, progress: 50, competition: null } };
    const weak = { components: { performance: 60, progress: 50, competition: null } };
    cohort.push(entry(40, { maturityOffset: -1.2 }, strong), entry(41, { maturityOffset: -1.2 }, weak));
    const flags = cohortFlags(cohort, RULES, S);
    expect(flags.get('a40')).toContain('late_developer');
    expect(flags.get('a41')).not.toContain('late_developer');
  });
});

describe('fairness, masking and trials', () => {
  it('compares shortlist make-up with the eligible pool', () => {
    const pool = [
      { sex: 'F', districtId: 'd1', relativeAgeQuarter: 1, maturityCategory: 'early' },
      { sex: 'M', districtId: 'd1', relativeAgeQuarter: 4, maturityCategory: 'late' },
      { sex: 'M', districtId: 'd2', relativeAgeQuarter: 1, maturityCategory: 'on_time' },
      { sex: 'F', districtId: 'd2', relativeAgeQuarter: 2, maturityCategory: null },
    ];
    const m = makeup(pool, [pool[0]!, pool[2]!]);
    expect(m.relativeAgeQuarter.find((r) => r.key === 'Q1')).toEqual({
      key: 'Q1',
      pool: 2,
      poolShare: 50,
      shortlist: 2,
      shortlistShare: 100,
      gap: 50,
    });
    expect(m.maturity.map((r) => r.key)).toContain('unknown');
  });

  it('masks candidates with codes that do not follow their order', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const codes = maskedCodes(ids, 'sel-1');
    expect([...codes.values()].sort()).toEqual(['C-01', 'C-02', 'C-03', 'C-04', 'C-05']);
    expect(maskedCodes(ids, 'sel-1')).toEqual(codes);
    expect(ids.map((i) => codes.get(i))).not.toEqual(['C-01', 'C-02', 'C-03', 'C-04', 'C-05']);
  });

  it('scores prospects against norms and ranks them with shared ranks for ties', () => {
    const norms: NormRow[] = [10, 16].map((age) => ({
      testCode: 'SBJ',
      sex: 'M',
      age,
      l: 1,
      m: 180,
      s: 0.1,
      provisional: false,
    })) as NormRow[];
    const r = trialScore(
      { SBJ: 180, UNKNOWN: 3 },
      [
        { testCode: 'SBJ', direction: 'higher' },
        { testCode: 'UNKNOWN', direction: 'higher' },
      ],
      'M',
      12,
      norms,
    );
    expect(r).toEqual({ score: 50, percentiles: { SBJ: 50 } });
    const ranks = meritRanks([
      { id: 'p1', score: 70 },
      { id: 'p2', score: 80 },
      { id: 'p3', score: 70 },
      { id: 'p4', score: null },
    ]);
    expect([...ranks.entries()]).toEqual([
      ['p2', 1],
      ['p1', 2],
      ['p3', 2],
    ]);
  });
});
