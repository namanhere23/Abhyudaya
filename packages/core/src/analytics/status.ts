import type { ProgressStatus } from '../codes';

/** Thresholds of the versioned status rule set (config `analytics.status.thresholds`, PRD §15.4). */
export interface StatusThresholds {
  ruleVersion: string;
  decliningC: number;
  decliningRci: number;
  stalledC: number;
  stalledPrevC: number;
  watchLow: number;
  watchHigh: number;
  minAttendance: number;
  minAssessments: number;
  windowDays: number;
  latestMaxAgeDays: number;
  noImprovementDays: number;
  rciThreshold: number;
}

export interface StatusInput {
  /** Cycles with at least one valid goal-test result in the last `windowDays`. */
  assessmentsInWindow: number;
  /** Days from the latest goal-test assessment to the status date; null when never assessed. */
  daysSinceLatest: number | null;
  /** Composite c of the latest cycle (null when no goal test has a c). */
  compositeC: number | null;
  /** Composite c of the previous cycle. */
  previousC: number | null;
  /** RCI per goal test in the latest cycle (injury-period results already excluded). */
  latestRci: Readonly<Record<string, number>>;
  /** Whether any goal test improved reliably (RCI ≥ threshold) within `noImprovementDays`. */
  reliableImprovementRecently: boolean;
  /** Attendance share over the latest cycle; null when nothing was marked. */
  attendance: number | null;
}

export type StatusReason =
  | 'too_few_assessments'
  | 'latest_too_old'
  | 'no_progress_score'
  | 'composite_low'
  | 'reliable_fall'
  | 'previous_cycle_low'
  | 'no_reliable_improvement'
  | 'low_attendance'
  | 'composite_watch'
  | 'single_reliable_fall';

export interface StatusResult {
  status: ProgressStatus;
  reasons: StatusReason[];
  ruleVersion: string;
}

/**
 * Status classification exactly as PRD §15.4, checked in order: Insufficient data, Declining, Stalled,
 * Watch, On track. Below the attendance minimum an athlete is not called Stalled (an absence alert is
 * raised instead); they show as Watch with the reason.
 */
export function classifyStatus(input: StatusInput, t: StatusThresholds): StatusResult {
  const result = (status: ProgressStatus, reasons: StatusReason[]): StatusResult => ({
    status,
    reasons,
    ruleVersion: t.ruleVersion,
  });
  if (input.assessmentsInWindow < t.minAssessments)
    return result('insufficient_data', ['too_few_assessments']);
  if (input.daysSinceLatest === null || input.daysSinceLatest > t.latestMaxAgeDays)
    return result('insufficient_data', ['latest_too_old']);
  const c = input.compositeC;
  if (c === null) return result('insufficient_data', ['no_progress_score']);

  const falls = Object.values(input.latestRci).filter((r) => r <= t.decliningRci).length;
  if (c <= t.decliningC && falls > 0) return result('declining', ['composite_low', 'reliable_fall']);

  if (c <= t.stalledC) {
    const prevLow = input.previousC !== null && input.previousC <= t.stalledPrevC;
    const noImprovement = !input.reliableImprovementRecently;
    if (prevLow || noImprovement) {
      const why: StatusReason[] = [
        'composite_low',
        prevLow ? 'previous_cycle_low' : 'no_reliable_improvement',
      ];
      if (input.attendance !== null && input.attendance < t.minAttendance)
        return result('watch', [...why, 'low_attendance']);
      return result('stalled', why);
    }
  }

  // −1.0 < c ≤ −0.5 is Watch. A lower c that did not meet the Declining or Stalled rule (for example after a
  // recent reliable improvement) is also Watch rather than On track.
  if (c <= t.watchHigh) return result('watch', ['composite_watch']);
  const anyFall = Object.values(input.latestRci).some((r) => r <= -t.rciThreshold);
  if (anyFall) return result('watch', ['single_reliable_fall']);
  return result('on_track', []);
}
