import {
  goalProgress,
  type GoalProgress,
  type ProgressStatus,
  type ReferenceMetric,
  type SyncReferencePack,
} from '@khel/core';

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

/** A metric's scores per assessment cycle, oldest first (the phone's metric detail). */
export function metricHistory(scores: readonly LocalMetricScore[], code: string) {
  return scores
    .filter((s) => s.metricCode === code)
    .sort((a, b) => a.asOf.localeCompare(b.asOf))
    .map((s) => ({ asOf: s.asOf, score: s.score, band: s.band }));
}

/** A goal as synced (coach notes stay on the server). */
export interface LocalGoal {
  id: string;
  athleteId: string;
  kind: string;
  titleEn: string;
  titleHi: string | null;
  testCode: string | null;
  metricCode: string | null;
  baselineValue: number | null;
  targetValue: number | null;
  unit: string | null;
  direction: 'higher' | 'lower' | null;
  startOn: string;
  targetDate: string;
  status: string;
}

/** The latest current valid result per test, as the phone holds it. */
export interface LocalResultValue {
  testCode?: string;
  value?: number | null;
  measuredOn: string;
  status: string;
  superseded?: boolean;
}

export interface GoalView extends LocalGoal {
  progress: GoalProgress;
}

/**
 * Open goals (active or proposed) with progress from what the phone holds: the latest result of the
 * goal's test or the latest score of its metric, through the same core maths as the server.
 */
export function goalsView(
  goals: readonly LocalGoal[],
  results: readonly LocalResultValue[],
  scores: readonly LocalMetricScore[],
  reference: SyncReferencePack | null,
  today: string,
): GoalView[] {
  // Until a reference pack carries the tolerance, whether a goal is on schedule is unknown.
  const tolerance = reference?.settings['goals.schedule_tolerance'] as number | undefined;
  const latestResult = (code: string) =>
    results
      .filter(
        (r) => r.testCode === code && r.status === 'valid' && !r.superseded && typeof r.value === 'number',
      )
      .sort((a, b) => b.measuredOn.localeCompare(a.measuredOn))[0]?.value ?? null;
  const latestScore = (code: string) =>
    scores.filter((s) => s.metricCode === code).sort((a, b) => b.asOf.localeCompare(a.asOf))[0]?.score ??
    null;
  return goals
    .filter((g) => g.status === 'active' || g.status === 'proposed')
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate))
    .map((g) => {
      const current =
        g.kind === 'test' && g.testCode
          ? latestResult(g.testCode)
          : g.kind === 'metric' && g.metricCode
            ? latestScore(g.metricCode)
            : null;
      const progress = goalProgress(g, current, today, tolerance ?? 0);
      return { ...g, progress: tolerance === undefined ? { ...progress, onSchedule: null } : progress };
    });
}
