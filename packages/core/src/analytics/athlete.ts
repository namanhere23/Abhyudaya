import type { DatedMark } from '../training/attendance';
import { attendanceRate } from '../training/attendance';
import { daysBetween, decimalAge } from '../time';
import type { NormRow } from '../assessment/norms';
import type { Direction } from '../scoring/attempts';
import type { ProgressStatus } from '../codes';
import { normResult } from './lms';
import { biologicalAge, estimateMaturity, type MaturityConfig } from './maturity';
import { applicableMappings, metricScore, metricTrend, type MetricBand, type MetricMapping } from './metrics';
import {
  compositeProgress,
  conditionalProgress,
  correlationFor,
  goalWeights,
  reliableChange,
} from './progress';
import { classifyStatus, type StatusInput, type StatusThresholds } from './status';

/**
 * One athlete's analytics from their results, injuries and attendance: derived scores, maturity, progress
 * status per assessment cycle and the four metrics per cycle. Pure, so the server job and an offline device
 * produce the same numbers from the same inputs (FR-ANL-01).
 */

export interface ResultFact {
  id: string;
  testCode: string;
  measuredOn: string;
  /** On the electronic-timing scale. */
  value: number;
  direction: Direction;
  typicalError: number;
  /** Growth measures (height, sitting height, weight) feed maturity, not cycles or metrics. */
  isGrowth: boolean;
}

export interface InjuryFact {
  occurredOn: string;
  returnedOn: string | null;
  expectedReturnOn: string | null;
  trainingImpact: string;
}

export interface AthleteFacts {
  athleteId: string;
  sex: string;
  dateOfBirth: string;
  sportCode: string | null;
  results: readonly ResultFact[];
  injuries: readonly InjuryFact[];
  attendance: readonly DatedMark[];
  /** The status date of the latest cycle (normally today, IST). */
  asOf: string;
}

export interface AnalyticsSettings {
  norms: readonly NormRow[];
  normVersion: string;
  correlation: { default: number; byTest?: Record<string, number> };
  compositeWeights: Record<string, Record<string, number>>;
  thresholds: StatusThresholds;
  maturity: MaturityConfig;
  injuryExcludedImpacts: readonly string[];
  /** A gap longer than this between assessment dates starts a new cycle. */
  cycleGapDays: number;
  mappings: readonly MetricMapping[];
  metrics: readonly { code: string; minCoverage: number }[];
  bands: readonly MetricBand[];
  trendCycles: number;
}

export interface DerivedScore {
  resultId: string;
  testCode: string;
  measuredOn: string;
  ageAtTest: number;
  adjustedValue: number;
  z: number;
  percentile: number;
  maturityAdjustedPercentile: number | null;
  provisional: boolean;
  normVersion: string;
}

export interface MaturityRow {
  measuredOn: string;
  offsetYears: number;
  errorYears: number;
  method: 'mirwald' | 'moore';
  category: 'early' | 'on_time' | 'late';
}

export interface TestProgress {
  c: number;
  rci: number;
  z1: number;
  z2: number;
}

export interface ProgressRow {
  cycleEnd: string;
  compositeC: number | null;
  cByTest: Record<string, TestProgress>;
  status: ProgressStatus;
  reasons: string[];
  ruleVersion: string;
  inputs: Record<string, unknown>;
}

export interface MetricRow {
  metricCode: string;
  asOf: string;
  score: number | null;
  coverage: number;
  band: string | null;
  provisional: boolean;
  explanation: Record<string, unknown>;
}

export interface AthleteAnalytics {
  derived: DerivedScore[];
  maturity: MaturityRow[];
  progress: ProgressRow[];
  metrics: MetricRow[];
}

const GROWTH = { height: 'HEIGHT', sitting: 'SITTING_HEIGHT', weight: 'WEIGHT' } as const;

/** Whether a date falls in an injury whose training impact leaves results out of progress (PRD §15.3). */
export function duringExcludedInjury(
  on: string,
  injuries: readonly InjuryFact[],
  impacts: readonly string[],
) {
  return injuries.some(
    (i) =>
      impacts.includes(i.trainingImpact) &&
      i.occurredOn <= on &&
      (i.returnedOn ?? i.expectedReturnOn ?? '9999-12-31') >= on,
  );
}

/** Assessment cycles: performance-test dates grouped while consecutive dates are within `gapDays`. */
export function assessmentCycles(
  dates: readonly string[],
  gapDays: number,
): { start: string; end: string }[] {
  const sorted = [...new Set(dates)].sort();
  const out: { start: string; end: string }[] = [];
  for (const d of sorted) {
    const last = out[out.length - 1];
    if (last && daysBetween(last.end, d) <= gapDays) last.end = d;
    else out.push({ start: d, end: d });
  }
  return out;
}

function maturityRows(f: AthleteFacts, cfg: MaturityConfig): MaturityRow[] {
  const on = (code: string, date: string) =>
    f.results.find((r) => r.testCode === code && r.measuredOn === date)?.value ?? null;
  const out: MaturityRow[] = [];
  const heights = f.results
    .filter((r) => r.testCode === GROWTH.height)
    .sort((a, b) => a.measuredOn.localeCompare(b.measuredOn));
  for (const h of heights) {
    if (out.some((m) => m.measuredOn === h.measuredOn)) continue;
    const est = estimateMaturity(
      {
        sex: f.sex,
        age: decimalAge(f.dateOfBirth, h.measuredOn),
        height: h.value,
        sittingHeight: on(GROWTH.sitting, h.measuredOn),
        weight: on(GROWTH.weight, h.measuredOn),
      },
      cfg,
    );
    if (est)
      out.push({
        measuredOn: h.measuredOn,
        offsetYears: est.offsetYears,
        errorYears: est.errorYears,
        method: est.method,
        category: est.category,
      });
  }
  return out;
}

function derivedScores(
  f: AthleteFacts,
  st: AnalyticsSettings,
  maturity: readonly MaturityRow[],
): DerivedScore[] {
  const out: DerivedScore[] = [];
  for (const r of f.results) {
    const age = decimalAge(f.dateOfBirth, r.measuredOn);
    const n = normResult(st.norms, r.testCode, f.sex, age, r.value, r.direction);
    if (!n) continue;
    // Maturity-adjusted: compare with athletes of the same biological age, from the latest estimate in the
    // past year, moved on by the time since it was made (FR-ANL-04).
    const est = [...maturity]
      .reverse()
      .find((m) => m.measuredOn <= r.measuredOn && daysBetween(m.measuredOn, r.measuredOn) <= 365);
    let adjusted: number | null = null;
    if (est && !r.isGrowth) {
      const elapsed = age - decimalAge(f.dateOfBirth, est.measuredOn);
      const bio = biologicalAge(est.offsetYears + elapsed, f.sex, st.maturity);
      const m = bio === null ? null : normResult(st.norms, r.testCode, f.sex, bio, r.value, r.direction);
      adjusted = m?.percentile ?? null;
    }
    out.push({
      resultId: r.id,
      testCode: r.testCode,
      measuredOn: r.measuredOn,
      ageAtTest: Math.round(age * 1000) / 1000,
      adjustedValue: r.value,
      z: n.z,
      percentile: n.percentile,
      maturityAdjustedPercentile: adjusted,
      provisional: n.provisional,
      normVersion: st.normVersion,
    });
  }
  return out;
}

export function athleteAnalytics(f: AthleteFacts, st: AnalyticsSettings): AthleteAnalytics {
  const maturity = maturityRows(f, st.maturity);
  const derived = derivedScores(f, st, maturity);
  const byId = new Map(f.results.map((r) => [r.id, r]));
  const perf = derived
    .filter((d) => !byId.get(d.resultId)!.isGrowth)
    .sort((a, b) => a.measuredOn.localeCompare(b.measuredOn) || a.resultId.localeCompare(b.resultId));
  const cycles = assessmentCycles(
    perf.map((d) => d.measuredOn),
    st.cycleGapDays,
  );
  const t = st.thresholds;
  const weights = goalWeights(st.compositeWeights, f.sportCode);
  const goal = (code: string) => (weights[code] ?? 0) > 0;
  const excluded = new Set(
    perf
      .filter((d) => duringExcludedInjury(d.measuredOn, f.injuries, st.injuryExcludedImpacts))
      .map((d) => d.resultId),
  );
  const usable = perf
    .filter((d) => goal(d.testCode) && !excluded.has(d.resultId))
    .sort((a, b) => a.measuredOn.localeCompare(b.measuredOn) || a.resultId.localeCompare(b.resultId));

  const progress: ProgressRow[] = [];
  const metrics: MetricRow[] = [];
  const cByCycle: Record<string, TestProgress>[] = [];
  cycles.forEach((cy, k) => {
    const last = k === cycles.length - 1;
    const statusDate = last && f.asOf > cy.end ? f.asOf : cy.end;
    // Conditional progress and reliable change per goal test, against its previous measurement in the window.
    const cByTest: Record<string, TestProgress> = {};
    for (const code of Object.keys(weights).filter(goal)) {
      const inCycle = usable.filter(
        (d) => d.testCode === code && d.measuredOn >= cy.start && d.measuredOn <= cy.end,
      );
      const x2 = inCycle[inCycle.length - 1];
      const prev = usable.filter(
        (d) =>
          d.testCode === code && d.measuredOn < cy.start && daysBetween(d.measuredOn, cy.end) <= t.windowDays,
      );
      const x1 = prev[prev.length - 1];
      if (!x1 || !x2) continue;
      const fact = byId.get(x2.resultId)!;
      cByTest[code] = {
        c: round(conditionalProgress(x1.z, x2.z, correlationFor(st.correlation, code)), 3),
        rci: round(reliableChange(x1.adjustedValue, x2.adjustedValue, fact.typicalError, fact.direction), 3),
        z1: x1.z,
        z2: x2.z,
      };
    }
    cByCycle.push(cByTest);
    const composite = compositeProgress(
      Object.fromEntries(Object.entries(cByTest).map(([c, v]) => [c, v.c])),
      weights,
    );
    const assessed = cycles
      .slice(0, k + 1)
      .filter((c) => daysBetween(c.end, statusDate) <= t.windowDays)
      .filter((c) => usable.some((d) => d.measuredOn >= c.start && d.measuredOn <= c.end));
    const latestAssessed = assessed[assessed.length - 1];
    const recentImprovement = cycles
      .slice(0, k + 1)
      .some(
        (c, j) =>
          daysBetween(c.end, statusDate) <= t.noImprovementDays &&
          Object.values(cByCycle[j]!).some((p) => p.rci >= t.rciThreshold),
      );
    const since = k > 0 ? cycles[k - 1]!.end : null;
    const marks = f.attendance.filter(
      (m) =>
        m.sessionDate <= statusDate &&
        (since ? m.sessionDate > since : daysBetween(m.sessionDate, statusDate) <= t.windowDays),
    );
    const input: StatusInput = {
      assessmentsInWindow: assessed.length,
      daysSinceLatest: latestAssessed ? daysBetween(latestAssessed.end, statusDate) : null,
      compositeC: composite?.c ?? null,
      previousC: k > 0 ? (progress[k - 1]!.compositeC ?? null) : null,
      latestRci: Object.fromEntries(Object.entries(cByTest).map(([c, v]) => [c, v.rci])),
      reliableImprovementRecently: recentImprovement,
      attendance: attendanceRate(marks),
    };
    const status = classifyStatus(input, t);
    progress.push({
      cycleEnd: cy.end,
      compositeC: composite?.c ?? null,
      cByTest,
      status: status.status,
      reasons: status.reasons,
      ruleVersion: status.ruleVersion,
      inputs: {
        ...input,
        attendance: input.attendance === null ? null : round(input.attendance, 3),
        statusDate,
        cycleStart: cy.start,
        compositeSe: composite?.se ?? null,
        weights: composite?.weights ?? {},
        excludedForInjury: perf
          .filter((d) => excluded.has(d.resultId) && d.measuredOn <= cy.end && d.measuredOn >= cy.start)
          .map((d) => d.resultId),
      },
    });

    // The four metrics as of the cycle's end, from each mapped test's latest percentile in the window.
    const age = decimalAge(f.dateOfBirth, cy.end);
    const windowed = perf.filter(
      (d) => d.measuredOn <= cy.end && daysBetween(d.measuredOn, cy.end) <= t.windowDays,
    );
    for (const def of st.metrics) {
      const maps = applicableMappings(st.mappings, def.code, { sportCode: f.sportCode, age, on: cy.end });
      const score = metricScore(
        def.code,
        maps,
        windowed.map((d) => ({
          testCode: d.testCode,
          resultId: d.resultId,
          value: d.adjustedValue,
          percentile: d.percentile,
          measuredOn: d.measuredOn,
          provisional: d.provisional,
          normVersion: d.normVersion,
        })),
        { minCoverage: def.minCoverage, bands: st.bands },
      );
      const series = [
        ...metrics.filter((m) => m.metricCode === def.code),
        { asOf: cy.end, score: score.score },
      ];
      const window = cycles.slice(Math.max(0, k + 1 - st.trendCycles), k + 1);
      const reliable = (sign: 1 | -1) =>
        maps.some((m) => {
          const xs = perf.filter(
            (d) => d.testCode === m.testCode && d.measuredOn >= window[0]!.start && d.measuredOn <= cy.end,
          );
          if (xs.length < 2) return false;
          const r = byId.get(xs[0]!.resultId)!;
          return (
            sign *
              reliableChange(
                xs[0]!.adjustedValue,
                xs[xs.length - 1]!.adjustedValue,
                r.typicalError,
                r.direction,
              ) >=
            t.rciThreshold
          );
        });
      metrics.push({
        metricCode: def.code,
        asOf: cy.end,
        score: score.score,
        coverage: score.coverage,
        band: score.band,
        provisional: score.provisional,
        explanation: {
          ...score.explanation,
          trend: metricTrend(series, st.trendCycles, reliable(1), reliable(-1)),
        },
      });
    }
  });
  return { derived, maturity, progress, metrics };
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
