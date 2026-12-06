import { daysBetween } from '../time';

/** Whole days between the session and the day it is entered or changed (0 = same day). */
export const entryAgeDays = (sessionDate: string, today: string): number => daysBetween(sessionDate, today);

/**
 * FR-TRN-04: entries up to `lateEntryDays` old are accepted as they are; older ones wait for the
 * institution head's approval and do not count in summaries until approved.
 */
export const needsApproval = (sessionDate: string, today: string, lateEntryDays: number): boolean =>
  entryAgeDays(sessionDate, today) > lateEntryDays;

/** A session cannot be logged for a day that has not happened yet. */
export const isFutureSession = (sessionDate: string, today: string): boolean => sessionDate > today;

/** Today's date in India (YYYY-MM-DD), which is the day coaches and approval windows go by. */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
