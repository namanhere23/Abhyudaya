import { z } from 'zod';

const trend = z
  .object({
    slopePerYear: z.number().nullable(),
    cycles: z.number(),
    direction: z.enum(['up', 'down', 'flat']).nullable(),
    reliable: z.boolean(),
  })
  .nullable();

export const metricSummary = z.object({
  id: z.string().nullable(),
  code: z.string(),
  nameEn: z.string(),
  nameHi: z.string(),
  descriptionEn: z.string(),
  descriptionHi: z.string(),
  icon: z.string(),
  colorToken: z.string(),
  score: z.number().nullable(),
  band: z.object({ code: z.string(), en: z.string(), hi: z.string() }).nullable(),
  coverage: z.number(),
  asOf: z.string().nullable(),
  provisional: z.boolean(),
  trend,
  nextLevel: z.object({ level: z.string(), target: z.number(), points: z.number() }).nullable(),
});

const explanationInput = z.looseObject({
  testCode: z.string(),
  nameEn: z.string(),
  nameHi: z.string(),
  unit: z.string(),
  value: z.number(),
  percentile: z.number(),
  measuredOn: z.string(),
  weight: z.number(),
  share: z.number(),
  provisional: z.boolean(),
  normVersion: z.string(),
  resultId: z.string(),
});

export const metricExplanation = z.looseObject({
  formula: z.string().optional(),
  weights: z.record(z.string(), z.number()).optional(),
  minCoverage: z.number().optional(),
  inputs: z.array(explanationInput),
  missing: z.array(z.object({ testCode: z.string(), nameEn: z.string(), nameHi: z.string() })),
});

export const metricDetail = metricSummary.extend({
  history: z.array(
    z.object({
      id: z.string(),
      asOf: z.string(),
      score: z.number().nullable(),
      band: z.string().nullable(),
      coverage: z.number(),
    }),
  ),
  explanation: metricExplanation.nullable(),
  configVersion: z.string().nullable(),
  levels: z.array(
    z.object({ level: z.string(), order: z.number(), score: z.number(), reached: z.boolean() }),
  ),
});

const benchmarkLevel = z.object({
  level: z.string(),
  order: z.number(),
  value: z.number(),
  source: z.string(),
});

const testScore = z.object({
  derivedId: z.string(),
  resultId: z.string(),
  testCode: z.string(),
  nameEn: z.string(),
  nameHi: z.string(),
  unit: z.string(),
  direction: z.enum(['higher', 'lower']),
  decimals: z.number(),
  isGrowth: z.boolean(),
  value: z.number(),
  percentile: z.number(),
  z: z.number(),
  maturityAdjustedPercentile: z.number().nullable(),
  provisional: z.boolean(),
  normVersion: z.string(),
  ageAtTest: z.number(),
  measuredOn: z.string(),
  gap: z
    .object({
      ageCategory: z.string(),
      basis: z.enum(['benchmarks', 'norms']),
      levels: z.array(benchmarkLevel),
      next: z
        .object({ level: z.string(), target: z.number(), units: z.number(), percent: z.number() })
        .nullable(),
      projection: z
        .object({
          years: z.object({ low: z.number(), mid: z.number(), high: z.number() }).nullable(),
          ratePerYear: z.number(),
        })
        .nullable(),
    })
    .nullable(),
});

const statusCode = z.enum(['on_track', 'watch', 'stalled', 'declining', 'insufficient_data']);

export const athleteAnalytics = z.object({
  athleteId: z.string(),
  sportCode: z.string().nullable(),
  status: z
    .object({
      id: z.string(),
      status: statusCode,
      reasons: z.array(z.string()),
      ruleVersion: z.string(),
      cycleEnd: z.string(),
      statusDate: z.string(),
      compositeC: z.number().nullable(),
      compositeSe: z.number().nullable(),
      cByTest: z.record(
        z.string(),
        z.object({ c: z.number(), rci: z.number(), z1: z.number(), z2: z.number() }),
      ),
    })
    .nullable(),
  statusHistory: z.array(
    z.object({ id: z.string(), cycleEnd: z.string(), status: statusCode, compositeC: z.number().nullable() }),
  ),
  metrics: z.array(metricSummary),
  tests: z.array(testScore),
  focusAreas: z.array(
    z.object({
      code: z.string(),
      focusEn: z.string(),
      focusHi: z.string(),
      rationale: z.string(),
      triggeredBy: z.array(
        z.object({
          fact: z.string(),
          op: z.string(),
          threshold: z.unknown(),
          actual: z.union([z.number(), z.string(), z.boolean()]),
        }),
      ),
    }),
  ),
  maturity: z
    .object({
      measuredOn: z.string(),
      offsetYears: z.number(),
      errorYears: z.number(),
      method: z.enum(['mirwald', 'moore']),
      category: z.enum(['early', 'on_time', 'late']),
    })
    .nullable(),
  relativeAge: z.object({ quarter: z.number(), cutoff: z.string() }),
});

export const explanation = z.object({
  kind: z.enum(['percentile', 'status', 'metric']),
  id: z.string(),
  athleteId: z.string(),
  value: z.number().nullable(),
  method: z.string(),
  versions: z.record(z.string(), z.string()),
  computedAt: z.string(),
  details: z.record(z.string(), z.unknown()),
});

export const runSummary = z.object({
  runId: z.string(),
  kind: z.string(),
  athletes: z.number(),
  normVersion: z.string().nullable(),
  normsFitted: z.boolean(),
  written: z.record(z.string(), z.number()),
  statusChanges: z.number(),
  dq: z.object({ issues: z.number(), resolved: z.number(), institutions: z.number() }).nullable(),
});

export const runView = z.object({
  id: z.string(),
  kind: z.string(),
  status: z.enum(['running', 'completed', 'failed']),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  stats: z.record(z.string(), z.unknown()),
  error: z.string().nullable(),
});
