import { daysBetween } from '../time';

export type DueState = 'never' | 'not_due' | 'due' | 'overdue';

export interface DueStatus {
  state: DueState;
  /** Days since the last core battery assessment (null when never assessed). */
  daysSince: number | null;
  /** The first day the next assessment is due. */
  dueFrom: string | null;
  /** Overdue past `assessment.overdue_alert_days`: raises an alert (FR-ASM-09). */
  alert: boolean;
}

/**
 * Whether an athlete's core battery is due (FR-ASM-09). The battery repeats every `interval.min` to
 * `interval.max` days (config `assessment.interval_days`); before the window it is not due, inside it is due,
 * after it is overdue. An athlete never assessed is due now.
 */
export function dueStatus(
  lastOn: string | null,
  today: string,
  interval: { min: number; max: number },
  alertDays: number,
): DueStatus {
  if (!lastOn) return { state: 'never', daysSince: null, dueFrom: today, alert: false };
  const daysSince = daysBetween(lastOn, today);
  const due = new Date(`${lastOn}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + interval.min);
  const state: DueState =
    daysSince < interval.min ? 'not_due' : daysSince <= interval.max ? 'due' : 'overdue';
  return { state, daysSince, dueFrom: due.toISOString().slice(0, 10), alert: daysSince > alertDays };
}
