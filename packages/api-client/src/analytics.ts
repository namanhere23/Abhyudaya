import type { ProgressStatus } from '@khel/core';
import type { ApiClient } from './index';

/* ---------------------------------- shapes ---------------------------------- */

export interface MetricTrend {
  slopePerYear: number | null;
  cycles: number;
  direction: 'up' | 'down' | 'flat' | null;
  reliable: boolean;
}

export interface MetricSummary {
  /** Id of the latest stored score, for "How is this calculated?"; null before the first score. */
  id: string | null;
  code: string;
  nameEn: string;
  nameHi: string;
  descriptionEn: string;
  descriptionHi: string;
  icon: string;
  colorToken: string;
  score: number | null;
  band: { code: string; en: string; hi: string } | null;
  coverage: number;
  asOf: string | null;
  provisional: boolean;
  trend: MetricTrend | null;
  nextLevel: { level: string; target: number; points: number } | null;
}

export interface ExplanationInput {
  testCode: string;
  nameEn: string;
  nameHi: string;
  unit: string;
  resultId: string;
  value: number;
  percentile: number;
  measuredOn: string;
  weight: number;
  share: number;
  provisional: boolean;
  normVersion: string;
}

export interface MetricExplanation {
  formula?: string;
  weights?: Record<string, number>;
  minCoverage?: number;
  inputs: ExplanationInput[];
  missing: { testCode: string; nameEn: string; nameHi: string }[];
  trend?: MetricTrend;
}

export interface MetricDetail extends MetricSummary {
  history: { id: string; asOf: string; score: number | null; band: string | null; coverage: number }[];
  explanation: MetricExplanation | null;
  configVersion: string | null;
  levels: { level: string; order: number; score: number; reached: boolean }[];
}

export interface BenchmarkLevel {
  level: string;
  order: number;
  value: number;
  source: string;
}

export interface TestScore {
  derivedId: string;
  resultId: string;
  testCode: string;
  nameEn: string;
  nameHi: string;
  unit: string;
  direction: 'higher' | 'lower';
  decimals: number;
  isGrowth: boolean;
  value: number;
  percentile: number;
  z: number;
  maturityAdjustedPercentile: number | null;
  provisional: boolean;
  normVersion: string;
  ageAtTest: number;
  measuredOn: string;
  gap: {
    ageCategory: string;
    basis: 'benchmarks' | 'norms';
    levels: BenchmarkLevel[];
    next: { level: string; target: number; units: number; percent: number } | null;
    projection: { years: { low: number; mid: number; high: number } | null; ratePerYear: number } | null;
  } | null;
}

export interface FocusAreaView {
  code: string;
  focusEn: string;
  focusHi: string;
  rationale: string;
  triggeredBy: { fact: string; op: string; threshold: unknown; actual: number | string | boolean }[];
}

export interface AthleteAnalytics {
  athleteId: string;
  sportCode: string | null;
  status: {
    id: string;
    status: ProgressStatus;
    reasons: string[];
    ruleVersion: string;
    cycleEnd: string;
    statusDate: string;
    compositeC: number | null;
    compositeSe: number | null;
    cByTest: Record<string, { c: number; rci: number; z1: number; z2: number }>;
  } | null;
  statusHistory: { id: string; cycleEnd: string; status: ProgressStatus; compositeC: number | null }[];
  metrics: MetricSummary[];
  tests: TestScore[];
  focusAreas: FocusAreaView[];
  maturity: {
    measuredOn: string;
    offsetYears: number;
    errorYears: number;
    method: 'mirwald' | 'moore';
    category: 'early' | 'on_time' | 'late';
  } | null;
  relativeAge: { quarter: number; cutoff: string };
}

export interface Explanation {
  kind: 'percentile' | 'status' | 'metric';
  id: string;
  athleteId: string;
  value: number | null;
  method: string;
  versions: Record<string, string>;
  computedAt: string;
  details: Record<string, unknown>;
}

export interface AnalyticsRunSummary {
  runId: string;
  kind: string;
  athletes: number;
  normVersion: string | null;
  normsFitted: boolean;
  written: Record<string, number>;
  statusChanges: number;
  dq: { issues: number; resolved: number; institutions: number } | null;
}

export interface AnalyticsRun {
  id: string;
  kind: string;
  status: 'running' | 'completed' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  stats: Record<string, unknown>;
  error: string | null;
}

/* ---------------------------------- client ---------------------------------- */

export function analyticsApi(c: ApiClient) {
  return {
    forAthlete: (athleteId: string) => c.get<AthleteAnalytics>(`/athletes/${athleteId}/analytics`),
    metrics: (athleteId: string) => c.get<MetricSummary[]>(`/athletes/${athleteId}/metrics`),
    metric: (athleteId: string, code: string) =>
      c.get<MetricDetail>(`/athletes/${athleteId}/metrics/${code}`),
    /** Inputs, method and versions of a stored percentile, status or metric score (FR-ANL-09). */
    explain: (id: string) => c.get<Explanation>(`/explain/${id}`),
    /** Starts a full run (202 with its id), or waits for it with `wait`. */
    run: (body: { refitNorms?: boolean; wait?: boolean } = {}) =>
      c.post<AnalyticsRunSummary | { runId: string }>('/admin/analytics/run', body),
    runs: () => c.get<AnalyticsRun[]>('/admin/analytics/runs'),
  };
}

export type AnalyticsApi = ReturnType<typeof analyticsApi>;
