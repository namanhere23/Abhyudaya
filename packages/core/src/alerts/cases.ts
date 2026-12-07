import type { CaseState } from '../codes';

/** States a case is still open in; the one-open-case rule and escalation look only at these. */
export const OPEN_CASE_STATES: readonly CaseState[] = [
  'new',
  'acknowledged',
  'action_planned',
  'follow_up_due',
];
export const isOpenCase = (s: CaseState): boolean => OPEN_CASE_STATES.includes(s);

/** Inbox order on every screen: overdue cases first, then the soonest deadline (ISO strings sort as dates). */
export function sortCaseInbox<T extends { overdue: boolean; deadlineAt: string }>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (a, b) => Number(b.overdue) - Number(a.overdue) || a.deadlineAt.localeCompare(b.deadlineAt),
  );
}

/**
 * Case workflow (PRD FR-ALR-04): New → Acknowledged → Action planned → Follow-up due → Resolved, with
 * Dismissed reachable from any open state. A follow-up that shows no change can go back to Action planned.
 */
export const CASE_TRANSITIONS: Readonly<Record<CaseState, readonly CaseState[]>> = {
  new: ['acknowledged', 'dismissed'],
  acknowledged: ['action_planned', 'resolved', 'dismissed'],
  action_planned: ['follow_up_due', 'resolved', 'dismissed'],
  follow_up_due: ['action_planned', 'resolved', 'dismissed'],
  resolved: [],
  dismissed: [],
};

export type CaseTransitionError =
  'illegal_transition' | 'outcome_required' | 'dismiss_reason_required' | 'follow_up_required';

/** Outcomes that claim the athlete got better, so need a measurement taken after the case opened. */
export const OUTCOMES_NEEDING_FOLLOW_UP: readonly string[] = ['recovered'];

/** Why a transition is refused, or null when it is allowed. */
export function checkCaseTransition(
  from: CaseState,
  to: CaseState,
  ctx: { outcomeCode?: string | null; dismissReasonCode?: string | null; hasFollowUpResult: boolean },
): CaseTransitionError | null {
  if (!CASE_TRANSITIONS[from].includes(to)) return 'illegal_transition';
  if (to === 'resolved') {
    if (!ctx.outcomeCode) return 'outcome_required';
    if (OUTCOMES_NEEDING_FOLLOW_UP.includes(ctx.outcomeCode) && !ctx.hasFollowUpResult)
      return 'follow_up_required';
  }
  if (to === 'dismissed' && !ctx.dismissReasonCode) return 'dismiss_reason_required';
  return null;
}
