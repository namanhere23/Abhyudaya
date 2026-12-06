import type { AttendanceStatus } from '../codes';

/** Statuses that count as attending: at the session, or representing the squad at a competition. */
export const ATTENDED: readonly AttendanceStatus[] = ['present', 'competition'];
/** Absences without a reason given; these build streaks and lower the attendance rate. */
export const UNEXCUSED: readonly AttendanceStatus[] = ['absent', 'unexplained'];

export interface DatedMark {
  sessionDate: string;
  status: AttendanceStatus;
}

/**
 * Consecutive unexcused absences counted back from the latest session (PRD FR-TRN-05). Excused
 * absences (leave, sick, injured) neither count nor break the streak; attending ends it.
 */
export function absenceStreak(marks: readonly DatedMark[]): number {
  const latestFirst = [...marks].sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  let streak = 0;
  for (const m of latestFirst) {
    if (ATTENDED.includes(m.status)) break;
    if (UNEXCUSED.includes(m.status)) streak++;
  }
  return streak;
}

/** Attended ÷ (attended + unexcused absences); null when there is nothing to rate. */
export function attendanceRate(marks: readonly DatedMark[]): number | null {
  const attended = marks.filter((m) => ATTENDED.includes(m.status)).length;
  const unexcused = marks.filter((m) => UNEXCUSED.includes(m.status)).length;
  return attended + unexcused ? attended / (attended + unexcused) : null;
}

export interface AttendanceSummary {
  sessions: number;
  attended: number;
  byStatus: Partial<Record<AttendanceStatus, number>>;
  rate: number | null;
  streak: number;
}

export function summarizeAttendance(marks: readonly DatedMark[]): AttendanceSummary {
  const byStatus: Partial<Record<AttendanceStatus, number>> = {};
  for (const m of marks) byStatus[m.status] = (byStatus[m.status] ?? 0) + 1;
  return {
    sessions: marks.length,
    attended: marks.filter((m) => ATTENDED.includes(m.status)).length,
    byStatus,
    rate: attendanceRate(marks),
    streak: absenceStreak(marks),
  };
}

export interface AbsenceRuleParams {
  /** Consecutive unexcused absences that raise the flag. */
  streak: number;
  /** Minimum four-week attendance rate before the flag is raised. */
  rate4wMin: number;
}

/** Whether an athlete meets the absence alert rule (thresholds come from the `absence` alert rule). */
export function absenceFlag(summary4w: AttendanceSummary, rule: AbsenceRuleParams): 'streak' | 'rate' | null {
  if (summary4w.streak >= rule.streak) return 'streak';
  if (summary4w.rate !== null && summary4w.rate < rule.rate4wMin) return 'rate';
  return null;
}
