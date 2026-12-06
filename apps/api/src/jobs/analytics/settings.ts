import { and, asc, eq } from 'drizzle-orm';
import {
  canonicalJson,
  type AnalyticsSettings,
  type MaturityConfig,
  type MetricBand,
  type NormRow,
  type StatusThresholds,
} from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { ConfigService } from '../../modules/config/service';

/** Everything the athlete pipeline needs besides the athlete's own data, read from config and the database. */
export interface RunSettings extends AnalyticsSettings {
  /** Seconds added to hand-timed results per test (config `assessment.hand_timing_adjustment_s`). */
  handTiming: Record<string, number>;
  /** Hash of the metric definitions, mappings and bands: stored with each metric score. */
  metricConfigVersion: string;
}

export async function loadSettings(
  ex: DbOrTx,
  config: ConfigService,
  norm: { rows: NormRow[]; version: string },
): Promise<RunSettings> {
  const [r, weights, thresholds, maturity, impacts, cycles, bands, trend, hand] = await Promise.all([
    config.get<AnalyticsSettings['correlation']>('analytics.progress.r', ex),
    config.get<AnalyticsSettings['compositeWeights']>('analytics.composite_weights', ex),
    config.get<StatusThresholds>('analytics.status.thresholds', ex),
    config.get<MaturityConfig>('analytics.maturity', ex),
    config.get<string[]>('analytics.injury_excluded_impacts', ex),
    config.get<{ gapDays: number }>('analytics.cycles', ex),
    config.get<MetricBand[]>('metrics.bands', ex),
    config.getNumber('metrics.trend_cycles', ex),
    config.get<Record<string, number>>('assessment.hand_timing_adjustment_s', ex),
  ]);
  const defs = await ex
    .select({
      code: s.metricDefinitions.code,
      minCoverage: s.metricDefinitions.minCoverage,
      version: s.metricDefinitions.version,
    })
    .from(s.metricDefinitions)
    .where(eq(s.metricDefinitions.active, true))
    .orderBy(asc(s.metricDefinitions.displayOrder));
  const mappings = await ex
    .select({
      metricCode: s.metricTestMappings.metricCode,
      testCode: s.metricTestMappings.testCode,
      weight: s.metricTestMappings.weight,
      sportCode: s.metricTestMappings.sportCode,
      ageMin: s.metricTestMappings.ageMin,
      ageMax: s.metricTestMappings.ageMax,
      validFrom: s.metricTestMappings.validFrom,
      validTo: s.metricTestMappings.validTo,
    })
    .from(s.metricTestMappings)
    .orderBy(asc(s.metricTestMappings.metricCode), asc(s.metricTestMappings.testCode));
  return {
    norms: norm.rows,
    normVersion: norm.version,
    correlation: r,
    compositeWeights: weights,
    thresholds,
    maturity,
    injuryExcludedImpacts: impacts,
    cycleGapDays: cycles.gapDays,
    mappings,
    metrics: defs.map((d) => ({ code: d.code, minCoverage: d.minCoverage })),
    bands,
    trendCycles: trend,
    handTiming: hand,
    metricConfigVersion: shortHash(canonicalJson({ defs, mappings, bands })),
  };
}

/** The active norm version's rows, or null when no version is active yet. */
export async function activeNorms(
  ex: DbOrTx,
): Promise<{ id: string; rows: NormRow[]; version: string } | null> {
  const [v] = await ex
    .select({ id: s.normVersions.id, code: s.normVersions.code })
    .from(s.normVersions)
    .where(eq(s.normVersions.isActive, true))
    .limit(1);
  if (!v) return null;
  const rows = await ex
    .select({
      testCode: s.normTables.testCode,
      sex: s.normTables.sex,
      age: s.normTables.age,
      l: s.normTables.l,
      m: s.normTables.m,
      s: s.normTables.s,
      n: s.normTables.n,
      provisional: s.normTables.provisional,
    })
    .from(s.normTables)
    .where(and(eq(s.normTables.normVersionId, v.id)))
    .orderBy(asc(s.normTables.testCode), asc(s.normTables.sex), asc(s.normTables.age));
  return { id: v.id, rows, version: v.code };
}

/** FNV-1a, 32-bit, as 8 hex digits: a short fingerprint of a configuration, not a security hash. */
export function shortHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}
