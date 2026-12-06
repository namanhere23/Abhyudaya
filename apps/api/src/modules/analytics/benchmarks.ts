import {
  ageCategoryAt,
  gapTo,
  nextBenchmark,
  normAt,
  normalQuantileOf,
  projectTime,
  valueAtZ,
  zScore,
  type BenchmarkLevel,
  type Direction,
  type Gap,
  type NormRow,
  type Projection,
} from '@khel/core';

export interface BenchmarkPolicy {
  testLevels: { level: string; order: number; percentile: number }[];
  metricLevels: { level: string; order: number; score: number }[];
  ageCategories: number[];
}

export interface TestGapInput {
  testCode: string;
  direction: Direction;
  decimals: number;
  value: number;
  sex: string;
  age: number;
  /** Benchmarks set by the technical committee for this sport, age category and sex. */
  levels: BenchmarkLevel[];
}

export interface TestGap {
  ageCategory: string;
  /** Where the levels came from: the committee's table, or the norms at the policy's percentiles. */
  basis: 'benchmarks' | 'norms';
  levels: BenchmarkLevel[];
  next: Gap | null;
  projection: Projection | null;
}

/**
 * Gap to the next benchmark level and the projected time to reach it (PRD §15.5, FR-ANL-03). Until the
 * committee sets benchmarks, levels are the norms' values at the configured percentiles, labelled so. The
 * expected improvement is what keeping the same centile for another year means at this age.
 */
export function testGap(
  x: TestGapInput,
  ctx: {
    norms: readonly NormRow[];
    normVersion: string;
    policy: BenchmarkPolicy;
    compositeC: number | null;
    projection: { spread: number; maxYears: number };
    stallC: number;
  },
): TestGap {
  const category = ageCategoryAt(x.age, ctx.policy.ageCategories);
  const round = (v: number) => Math.round(v * 10 ** x.decimals) / 10 ** x.decimals;
  const norm = normAt(ctx.norms, x.testCode, x.sex, x.age);
  let levels = x.levels;
  let basis: TestGap['basis'] = 'benchmarks';
  if (!levels.length && norm) {
    basis = 'norms';
    levels = ctx.policy.testLevels.flatMap((l) => {
      const v = valueAtZ(norm, normalQuantileOf(l.percentile / 100), x.direction);
      return v === null
        ? []
        : [
            {
              level: l.level,
              order: l.order,
              value: round(v),
              source: `p${l.percentile} ${ctx.normVersion}`,
            },
          ];
    });
  }
  const target = nextBenchmark(x.value, levels, x.direction);
  if (!target) return { ageCategory: category, basis, levels, next: null, projection: null };
  const next = gapTo(x.value, target, x.direction);
  let projection: Projection | null = null;
  const later = normAt(ctx.norms, x.testCode, x.sex, x.age + 1);
  const z = norm ? zScore(norm, x.value, x.direction) : null;
  if (norm && later && z !== null) {
    const now = valueAtZ(norm, z, x.direction);
    const then = valueAtZ(later, z, x.direction);
    if (now !== null && then !== null) {
      const rate = (then - now) * (x.direction === 'lower' ? -1 : 1);
      projection = projectTime(next.units, rate, ctx.compositeC, { ...ctx.projection, stallC: ctx.stallC });
    }
  }
  return { ageCategory: category, basis, levels, next, projection };
}

/** The next metric level (scores on the 0–100 scale from `benchmarks.policy.metricLevels`). */
export function metricGap(score: number | null, policy: BenchmarkPolicy) {
  if (score === null) return null;
  const next = [...policy.metricLevels].sort((a, b) => a.order - b.order).find((l) => score < l.score);
  return next
    ? { level: next.level, target: next.score, points: Math.round((next.score - score) * 10) / 10 }
    : null;
}
