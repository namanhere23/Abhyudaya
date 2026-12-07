import { describe, expect, it } from 'vitest';
import type { DatedMark } from '../training/attendance';
import { checkCaseTransition, isOpenCase, sortCaseInbox } from './cases';
import { inQuietHours, releaseAt } from './delivery';
import { isOverdue, nextEscalationRole } from './escalation';
import {
  absenceTrigger,
  assessmentOverdueTrigger,
  bmiOf,
  bmiTrigger,
  dataQualityTrigger,
  injuryOverdueTrigger,
  progressTrigger,
} from './triggers';

/** An instant given as IST wall-clock time. */
const ist = (s: string) => new Date(`${s}+05:30`);
const QUIET = { startHour: 21, endHour: 7 };

describe('case state machine', () => {
  const ok = { hasFollowUpResult: false };
  it('follows new → acknowledged → action planned → follow-up due → resolved', () => {
    expect(checkCaseTransition('new', 'acknowledged', ok)).toBeNull();
    expect(checkCaseTransition('acknowledged', 'action_planned', ok)).toBeNull();
    expect(checkCaseTransition('action_planned', 'follow_up_due', ok)).toBeNull();
    expect(checkCaseTransition('follow_up_due', 'resolved', { ...ok, outcomeCode: 'improved' })).toBeNull();
    expect(checkCaseTransition('follow_up_due', 'action_planned', ok)).toBeNull();
  });

  it('rejects illegal moves and closed cases', () => {
    expect(checkCaseTransition('new', 'resolved', { ...ok, outcomeCode: 'improved' })).toBe(
      'illegal_transition',
    );
    expect(checkCaseTransition('new', 'follow_up_due', ok)).toBe('illegal_transition');
    expect(checkCaseTransition('resolved', 'acknowledged', ok)).toBe('illegal_transition');
    expect(checkCaseTransition('dismissed', 'new', ok)).toBe('illegal_transition');
    expect(isOpenCase('follow_up_due')).toBe(true);
    expect(isOpenCase('dismissed')).toBe(false);
  });

  it('needs an outcome to resolve, a reason to dismiss, and a follow-up result for "recovered"', () => {
    expect(checkCaseTransition('acknowledged', 'resolved', ok)).toBe('outcome_required');
    expect(checkCaseTransition('new', 'dismissed', ok)).toBe('dismiss_reason_required');
    expect(checkCaseTransition('new', 'dismissed', { ...ok, dismissReasonCode: 'false_alarm' })).toBeNull();
    expect(checkCaseTransition('action_planned', 'resolved', { ...ok, outcomeCode: 'recovered' })).toBe(
      'follow_up_required',
    );
    expect(
      checkCaseTransition('action_planned', 'resolved', {
        outcomeCode: 'recovered',
        hasFollowUpResult: true,
      }),
    ).toBeNull();
  });
});

describe('quiet hours in IST', () => {
  it('holds messages from 21:00 to 06:59 and releases them at 07:00', () => {
    expect(inQuietHours(ist('2026-12-07T20:59:59'), QUIET)).toBe(false);
    expect(inQuietHours(ist('2026-12-07T21:00:00'), QUIET)).toBe(true);
    expect(inQuietHours(ist('2026-12-08T06:59:59'), QUIET)).toBe(true);
    expect(inQuietHours(ist('2026-12-08T07:00:00'), QUIET)).toBe(false);
  });

  it('sends now outside quiet hours, else at the next 07:00 IST', () => {
    const day = ist('2026-12-07T14:00:00');
    expect(releaseAt(day, QUIET)).toEqual(day);
    expect(releaseAt(ist('2026-12-07T22:30:00'), QUIET)).toEqual(ist('2026-12-08T07:00:00'));
    expect(releaseAt(ist('2026-12-08T00:15:00'), QUIET)).toEqual(ist('2026-12-08T07:00:00'));
    // 23:00 IST is still the previous UTC evening's date: the release must be the next IST morning.
    expect(releaseAt(ist('2026-12-31T23:00:00'), QUIET)).toEqual(ist('2027-01-01T07:00:00'));
  });

  it('handles a window that does not cross midnight', () => {
    const lunch = { startHour: 13, endHour: 14 };
    expect(inQuietHours(ist('2026-12-07T13:30:00'), lunch)).toBe(true);
    expect(releaseAt(ist('2026-12-07T13:30:00'), lunch)).toEqual(ist('2026-12-07T14:00:00'));
  });
});

describe('escalation ladder', () => {
  const ladder = ['coach', 'institution_head', 'district_officer', 'division_officer', 'directorate'];
  it('climbs one level at a time and stops at the top', () => {
    expect(nextEscalationRole(ladder, 'coach')).toBe('institution_head');
    expect(nextEscalationRole(ladder, 'district_officer')).toBe('division_officer');
    expect(nextEscalationRole(ladder, 'directorate')).toBeNull();
    expect(nextEscalationRole(ladder, 'auditor')).toBeNull();
  });

  it('counts a case overdue only when open, past its deadline and not snoozed', () => {
    const now = new Date('2026-12-07T10:00:00Z');
    const past = new Date('2026-12-07T09:00:00Z');
    expect(isOverdue({ state: 'new', deadlineAt: past, snoozedUntil: null }, now)).toBe(true);
    expect(isOverdue({ state: 'resolved', deadlineAt: past, snoozedUntil: null }, now)).toBe(false);
    expect(isOverdue({ state: 'new', deadlineAt: now, snoozedUntil: new Date('2026-12-09') }, now)).toBe(
      false,
    );
    expect(isOverdue({ state: 'new', deadlineAt: new Date('2026-12-08'), snoozedUntil: null }, now)).toBe(
      false,
    );
  });
});

describe('alert triggers', () => {
  it('stalled and declining follow the latest analytics status', () => {
    const st = { status: 'stalled', cycleEnd: '2026-11-30', compositeC: 0.2, reasons: ['below_expected'] };
    expect(progressTrigger('stalled', st)?.evidence).toMatchObject({ compositeC: 0.2 });
    expect(progressTrigger('declining', st)).toBeNull();
    expect(progressTrigger('stalled', { ...st, status: 'on_track' })).toBeNull();
  });

  it('absence fires on a streak or a low four-week rate, not otherwise', () => {
    const m = (d: string, status: DatedMark['status']): DatedMark => ({ sessionDate: d, status });
    const params = { streak: 3, rate4wMin: 0.6 };
    const streak = [
      m('2026-12-01', 'present'),
      m('2026-12-02', 'absent'),
      m('2026-12-03', 'sick'),
      m('2026-12-04', 'absent'),
      m('2026-12-05', 'unexplained'),
    ];
    expect(absenceTrigger(streak, params)).toMatchObject({ reason: 'absence_streak', params: { streak: 3 } });
    const rate = [
      m('2026-12-01', 'absent'),
      m('2026-12-02', 'absent'),
      m('2026-12-03', 'present'),
      m('2026-12-04', 'absent'),
      m('2026-12-05', 'present'),
    ];
    expect(absenceTrigger(rate, params)).toMatchObject({ reason: 'absence_rate', params: { percent: 40 } });
    const fine = [
      m('2026-12-01', 'present'),
      m('2026-12-02', 'leave'),
      m('2026-12-03', 'present'),
      m('2026-12-04', 'absent'),
    ];
    expect(absenceTrigger(fine, params)).toBeNull();
    expect(absenceTrigger([], params)).toBeNull();
  });

  it('assessment overdue counts from the last result, or from enrolment when never assessed', () => {
    const p = { days: 100 };
    expect(assessmentOverdueTrigger('2026-08-01', '2025-01-01', '2026-12-07', p)).toMatchObject({
      reason: 'assessment_overdue',
      params: { days: 128, limit: 100 },
    });
    expect(assessmentOverdueTrigger('2026-10-01', '2025-01-01', '2026-12-07', p)).toBeNull();
    expect(assessmentOverdueTrigger(null, '2026-11-01', '2026-12-07', p)).toBeNull();
    expect(assessmentOverdueTrigger(null, '2026-01-01', '2026-12-07', p)?.reason).toBe('assessment_never');
  });

  it('injury overdue waits for the grace period and ignores returned athletes', () => {
    const p = { graceDays: 3 };
    expect(
      injuryOverdueTrigger({ expectedReturnOn: '2026-12-01', returnedOn: null }, '2026-12-07', p),
    ).toMatchObject({
      params: { days: 6 },
    });
    expect(
      injuryOverdueTrigger({ expectedReturnOn: '2026-12-05', returnedOn: null }, '2026-12-07', p),
    ).toBeNull();
    expect(
      injuryOverdueTrigger({ expectedReturnOn: '2026-12-01', returnedOn: '2026-12-06' }, '2026-12-07', p),
    ).toBeNull();
    expect(injuryOverdueTrigger({ expectedReturnOn: null, returnedOn: null }, '2026-12-07', p)).toBeNull();
  });

  it('BMI-for-age fires outside the z range in either direction', () => {
    expect(bmiOf(160, 51.2)).toBeCloseTo(20, 5);
    const p = { zLow: -2, zHigh: 2 };
    expect(bmiTrigger(14.1, -2.34, p)).toMatchObject({ reason: 'bmi_low', params: { bmi: 14.1, z: -2.3 } });
    expect(bmiTrigger(29, 2.5, p)?.reason).toBe('bmi_high');
    expect(bmiTrigger(19, 0.4, p)).toBeNull();
    expect(bmiTrigger(16, -2, p)).toBeNull();
  });

  it('data quality fires on a low score or open high-severity issues', () => {
    expect(dataQualityTrigger(64.6, 0, { scoreMin: 70 })).toMatchObject({
      reason: 'dq_score',
      params: { score: 65 },
    });
    expect(dataQualityTrigger(82, 2, { scoreMin: 70 })).toMatchObject({
      reason: 'dq_issues',
      params: { count: 2 },
    });
    expect(dataQualityTrigger(82, 0, { scoreMin: 70 })).toBeNull();
    expect(dataQualityTrigger(null, 0, { scoreMin: 70 })).toBeNull();
  });
});

describe('inbox order', () => {
  it('puts overdue cases first, then the soonest deadline', () => {
    const rows = sortCaseInbox([
      { id: 'a', overdue: false, deadlineAt: '2026-12-20T00:00:00.000Z' },
      { id: 'b', overdue: false, deadlineAt: '2026-12-10T00:00:00.000Z' },
      { id: 'c', overdue: true, deadlineAt: '2026-12-25T00:00:00.000Z' },
    ]);
    expect(rows.map((r) => r.id)).toEqual(['c', 'b', 'a']);
  });
});
