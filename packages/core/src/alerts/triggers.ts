import { absenceFlag, summarizeAttendance, type DatedMark } from '../training/attendance';
import { daysBetween } from '../time';

/** What a trigger found: the reason (an i18n key under `alerts.reason` with its values) and the evidence. */
export interface TriggerHit {
  reason: string;
  params: Record<string, string | number>;
  evidence: Record<string, unknown>;
}

const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;

/** Stalled or declining: the analytics status of the latest cycle (FR-ANL-06). */
export function progressTrigger(
  type: 'stalled' | 'declining',
  status: { status: string; cycleEnd: string; compositeC: number | null; reasons: string[] },
): TriggerHit | null {
  if (status.status !== type) return null;
  return {
    reason: type,
    params: { cycleEnd: status.cycleEnd },
    evidence: { cycleEnd: status.cycleEnd, compositeC: status.compositeC, reasons: status.reasons },
  };
}

/** Absence streak or a four-week attendance drop (FR-TRN-05 thresholds from the rule). */
export function absenceTrigger(
  marks: readonly DatedMark[],
  params: Record<string, unknown>,
): TriggerHit | null {
  const summary = summarizeAttendance(marks);
  const flag = absenceFlag(summary, { streak: num(params.streak, 3), rate4wMin: num(params.rate4wMin, 0.6) });
  if (!flag) return null;
  const percent = summary.rate === null ? 0 : Math.round(summary.rate * 100);
  return {
    reason: flag === 'streak' ? 'absence_streak' : 'absence_rate',
    params: { streak: summary.streak, percent },
    evidence: { streak: summary.streak, rate4w: summary.rate, sessions: summary.sessions },
  };
}

/** No assessment for longer than the rule allows; counted from enrolment when never assessed. */
export function assessmentOverdueTrigger(
  lastMeasuredOn: string | null,
  enrolledOn: string,
  asOf: string,
  params: Record<string, unknown>,
): TriggerHit | null {
  const limit = num(params.days, 100);
  const since = lastMeasuredOn ?? enrolledOn;
  const days = daysBetween(since, asOf);
  if (days <= limit) return null;
  return {
    reason: lastMeasuredOn ? 'assessment_overdue' : 'assessment_never',
    params: { days, limit },
    evidence: { lastMeasuredOn, enrolledOn, days },
  };
}

/** An open injury past its expected return date plus the grace period. */
export function injuryOverdueTrigger(
  injury: { expectedReturnOn: string | null; returnedOn: string | null },
  asOf: string,
  params: Record<string, unknown>,
): TriggerHit | null {
  if (!injury.expectedReturnOn || (injury.returnedOn && injury.returnedOn <= asOf)) return null;
  const late = daysBetween(injury.expectedReturnOn, asOf);
  if (late <= num(params.graceDays, 3)) return null;
  return {
    reason: 'injury_overdue',
    params: { days: late },
    evidence: { expectedReturnOn: injury.expectedReturnOn, daysLate: late },
  };
}

/** BMI from height (cm) and weight (kg). */
export const bmiOf = (heightCm: number, weightKg: number): number => weightKg / (heightCm / 100) ** 2;

/** BMI-for-age outside the configured z range: a prompt to check in, not a diagnosis. */
export function bmiTrigger(bmi: number, z: number, params: Record<string, unknown>): TriggerHit | null {
  const low = num(params.zLow, -2);
  const high = num(params.zHigh, 2);
  if (z >= low && z <= high) return null;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  return {
    reason: z < low ? 'bmi_low' : 'bmi_high',
    params: { bmi: round1(bmi), z: round1(z) },
    evidence: { bmi: round1(bmi), z: round1(z), zLow: low, zHigh: high },
  };
}

/** An institution's Data Quality Score below the minimum, or open high-severity integrity issues. */
export function dataQualityTrigger(
  score: number | null,
  highIssues: number,
  params: Record<string, unknown>,
): TriggerHit | null {
  const min = num(params.scoreMin, 70);
  if (score !== null && score < min)
    return {
      reason: 'dq_score',
      params: { score: Math.round(score), min },
      evidence: { score, min, highIssues },
    };
  if (highIssues > 0)
    return { reason: 'dq_issues', params: { count: highIssues }, evidence: { score, highIssues } };
  return null;
}
