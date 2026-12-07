import type { ProgressStatus, ReferenceMetric, SyncReferencePack } from '@khel/core';

/** Rows as pulled to the phone (P10 sync buckets). */
export interface LocalProgress {
  id: string;
  athleteId: string;
  cycleEnd: string;
  status: ProgressStatus;
  reasons?: string[];
  ruleVersion: string;
  isLatest: boolean;
  compositeC: number | null;
}
export interface LocalMetricScore {
  id: string;
  athleteId: string;
  metricCode: string;
  asOf: string;
  score: number | null;
  band: string | null;
}

interface Band {
  min: number;
  code: string;
  en: string;
  hi: string;
}

export interface MetricView {
  code: string;
  nameEn: string;
  nameHi: string;
  score: number | null;
  band: Band | null;
  asOf: string | null;
}

export interface PerformanceView {
  status: LocalProgress | null;
  metrics: MetricView[];
}

/**
 * The athlete's latest status and four metric scores from what the phone holds. The server computes them
 * (one analytics implementation); the phone only shows them, labelled with the names and bands of the
 * reference pack.
 */
export function performanceView(
  progress: readonly LocalProgress[],
  scores: readonly LocalMetricScore[],
  reference: SyncReferencePack | null,
): PerformanceView {
  const status =
    progress.find((p) => p.isLatest) ??
    [...progress].sort((a, b) => b.cycleEnd.localeCompare(a.cycleEnd))[0] ??
    null;
  const bands = (reference?.settings['metrics.bands'] as Band[] | undefined) ?? [];
  const defs: ReferenceMetric[] = [...(reference?.metrics ?? [])].sort(
    (a, b) => a.displayOrder - b.displayOrder,
  );
  const codes = defs.length ? defs.map((d) => d.code) : [...new Set(scores.map((s) => s.metricCode))].sort();
  const metrics = codes.map((code) => {
    const def = defs.find((d) => d.code === code);
    const latest = scores
      .filter((s) => s.metricCode === code)
      .sort((a, b) => b.asOf.localeCompare(a.asOf))[0];
    return {
      code,
      nameEn: def?.nameEn ?? code,
      nameHi: def?.nameHi ?? code,
      score: latest?.score ?? null,
      band: bands.find((b) => b.code === latest?.band) ?? null,
      asOf: latest?.asOf ?? null,
    };
  });
  return { status, metrics };
}

/** Status colour tone, always shown with its label. */
export const STATUS_TONE: Record<ProgressStatus, 'good' | 'watch' | 'serious' | 'critical' | 'none'> = {
  on_track: 'good',
  watch: 'watch',
  stalled: 'serious',
  declining: 'critical',
  insufficient_data: 'none',
};
