import type { CaseState } from '../codes';
import { isOpenCase } from './cases';

/** The next role up the escalation ladder, or null at the top (or when the role is not on it). */
export function nextEscalationRole(ladder: readonly string[], role: string): string | null {
  const at = ladder.indexOf(role);
  return at >= 0 && at < ladder.length - 1 ? ladder[at + 1]! : null;
}

/** A case is overdue when it is open, its deadline has passed and it is not snoozed. */
export function isOverdue(
  c: { state: CaseState; deadlineAt: Date; snoozedUntil: Date | null },
  now: Date,
): boolean {
  if (!isOpenCase(c.state)) return false;
  if (c.snoozedUntil && c.snoozedUntil > now) return false;
  return c.deadlineAt <= now;
}
