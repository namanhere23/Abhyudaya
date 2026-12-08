import { and, eq, sql } from 'drizzle-orm';
import {
  daysBetween,
  decimalAge,
  istToday,
  resultFeedback,
  scoreAttempts,
  type ResultFeedback,
  type ResultPayload,
} from '@khel/core';
import { schema as s } from '@khel/db';
import { NotFoundError, RuleViolationError, ValidationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { CaptureGate } from '../registry/consent';
import type { PolicyService } from '../../policy/service';
import type { WriteContext, WriteOutcome } from '../training/service';
import type { FeedbackContext } from './context';

type ResultRow = typeof s.results.$inferSelect;

/** Days a measurement date may run ahead of the server's date (device time zones, midnight entry). */
const FUTURE_TOLERANCE_DAYS = 1;

/** Outbox topic the analytics engine (P10) consumes to recompute an athlete's scores. */
export const RECOMPUTE_TOPIC = 'analytics.recompute';

/**
 * Test results (ASM). Measurements are append-only: a correction is a new row that supersedes the old one
 * (AGENTS.md §3). The server recomputes the recorded value from the attempts with the test's own scoring
 * rule, so a device cannot store a value its attempts do not support, and checks it with the same
 * feedback rules the device showed the tester (FR-ASM-04, FR-ASM-05).
 */
export class AssessmentService {
  constructor(
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly consent: CaptureGate,
    private readonly context: FeedbackContext,
  ) {}

  /**
   * `legacy`: a historical result from a bulk import (FR-REG-09). It is stored with `legacy = true` and is
   * not stopped by a big change from the previous result (the file was reviewed in the dry run); every
   * other check, the recompute and the audit entry are the same.
   */
  async recordResult(
    p: ResultPayload,
    ctx: WriteContext,
    opts: { legacy?: boolean } = {},
  ): Promise<WriteOutcome<ResultRow> & { feedback?: ResultFeedback }> {
    const { user, tx } = ctx;
    const [existing] = await tx.select().from(s.results).where(eq(s.results.id, p.id));
    if (existing) {
      // Same id twice is a replay of the same measurement; anything else is a client bug.
      if (existing.athleteId !== p.athleteId || existing.testVersionId !== p.testVersionId)
        throw new RuleViolationError('id_reused', 'This record id already belongs to another result');
      return { row: existing, created: false };
    }

    await this.policy.assertAthlete(user, 'results.enter', p.athleteId, tx);
    await this.consent.gate(p.athleteId, 'result', tx);
    const [athlete] = await tx
      .select({ dob: s.athletes.dateOfBirth, sex: s.athletes.sex })
      .from(s.athletes)
      .where(eq(s.athletes.id, p.athleteId));
    const [test] = await tx.select().from(s.testVersions).where(eq(s.testVersions.id, p.testVersionId));
    if (!athlete) throw new NotFoundError('Athlete');
    if (!test) throw new NotFoundError('Test');

    const today = istToday(); // the measurement day is an Indian calendar day
    if (daysBetween(today, p.measuredOn) > FUTURE_TOLERANCE_DAYS)
      throw new ValidationError('The measurement date is in the future', [
        { path: 'measuredOn', message: 'Use the date the test was done' },
      ]);
    if (!test.methods.includes(p.method))
      throw new RuleViolationError('method_not_allowed', `This test is not measured by ${p.method}`, [
        { path: 'method', message: `Allowed: ${test.methods.join(', ')}` },
      ]);
    if (p.status !== 'valid' && p.status !== 'absent' && !p.statusReason?.trim())
      throw new ValidationError('Say why the result is not valid', [
        { path: 'statusReason', message: 'Required for injured or invalid' },
      ]);

    let eventId = p.eventId ?? null;
    let sameMeasurement = false;
    if (p.supersedesId) {
      const [old] = await tx
        .select({
          athleteId: s.results.athleteId,
          testCode: s.results.testCode,
          eventId: s.results.eventId,
          measuredOn: s.results.measuredOn,
          superseded: s.results.superseded,
        })
        .from(s.results)
        .where(eq(s.results.id, p.supersedesId))
        .for('update');
      if (
        !old ||
        old.athleteId !== p.athleteId ||
        old.testCode !== test.testCode ||
        (eventId !== null && old.eventId !== eventId)
      )
        throw new RuleViolationError(
          'bad_correction',
          'A correction must replace a result of the same athlete, test and event',
        );
      if (old.superseded)
        throw new RuleViolationError(
          'stale_result',
          'This result has already been corrected. Reload the station.',
        );
      eventId = old.eventId;
      sameMeasurement = old.measuredOn === p.measuredOn;
    }
    if (eventId) await this.assertEventOpen(eventId, ctx, p.measuredOn, sameMeasurement);

    const value =
      p.status === 'valid'
        ? scoreAttempts(p.attempts, test.scoringRule, test.direction, test.decimals)
        : null;
    if (p.status === 'valid' && value === null)
      throw new ValidationError('Record at least one attempt', [{ path: 'attempts', message: 'Required' }]);
    if (p.attempts.length > test.attempts)
      throw new ValidationError(`This test allows ${test.attempts} attempt(s)`, [
        { path: 'attempts', message: `At most ${test.attempts}` },
      ]);

    let feedback: ResultFeedback | undefined;
    if (value !== null) {
      const settings = await this.context.settings(tx);
      const exclude = p.supersedesId ? [p.supersedesId] : [];
      const [previous, norms] = await Promise.all([
        this.context.previous(p.athleteId, test.testCode, p.measuredOn, exclude, settings.handTiming, tx),
        this.context.norms([test.testCode], tx),
      ]);
      feedback = resultFeedback({
        test: { ...test, testCode: test.testCode },
        value,
        method: p.method,
        age: decimalAge(athlete.dob, p.measuredOn),
        sex: athlete.sex,
        previous,
        norms,
        settings,
      });
      if (feedback.implausible && !p.confirmedOutlier)
        throw new RuleViolationError(
          'implausible',
          `${value} ${test.unit} is outside the expected range ${feedback.band!.min}–${feedback.band!.max}. Re-check it, then confirm.`,
          [
            {
              path: 'attempts',
              message: `Expected ${feedback.band!.min}–${feedback.band!.max} ${test.unit}`,
            },
          ],
        );
      if (feedback.bigChange && !p.confirmedOutlier && !opts.legacy)
        throw new RuleViolationError(
          'big_change',
          `${value} ${test.unit} differs from the last result by ${Math.abs(feedback.changeTypicalErrors!)} typical errors. Re-check it, then confirm.`,
          [{ path: 'attempts', message: `Change of ${feedback.change} ${test.unit}` }],
        );
    }

    const exceptional = feedback?.exceptional ?? false;
    const [row] = await tx
      .insert(s.results)
      .values({
        id: p.id,
        eventId,
        athleteId: p.athleteId,
        testVersionId: test.id,
        testCode: test.testCode,
        attempts: p.attempts,
        value,
        unit: test.unit,
        method: p.method,
        measuredOn: p.measuredOn,
        enteredBy: user.userId,
        deviceId: ctx.deviceId ?? null,
        status: p.status,
        statusReason: p.statusReason ?? null,
        supersedesId: p.supersedesId ?? null,
        confirmedOutlier: p.confirmedOutlier,
        exceptional,
        legacy: opts.legacy ?? false,
      })
      .returning();
    if (p.supersedesId)
      await tx
        .update(s.results)
        .set({ superseded: true, updatedAt: new Date() })
        .where(and(eq(s.results.id, p.supersedesId), sql`not ${s.results.superseded}`));

    // Analytics (P10) recomputes the athlete's scores from this outbox entry.
    await tx.insert(s.outbox).values({
      topic: RECOMPUTE_TOPIC,
      payload: { athleteId: p.athleteId, testCode: test.testCode, resultId: p.id },
    });

    await this.audit.append(
      {
        actorUserId: user.userId,
        actorRole: user.role,
        action: p.supersedesId ? 'result.correct' : 'result.create',
        objectType: 'result',
        objectId: p.id,
        deviceId: ctx.deviceId ?? null,
        details: {
          athleteId: p.athleteId,
          testCode: test.testCode,
          value,
          method: p.method,
          ...(p.supersedesId ? { supersedes: p.supersedesId } : {}),
          ...(p.confirmedOutlier ? { confirmedOutlier: true } : {}),
          ...(exceptional ? { exceptional: true } : {}),
          ...(opts.legacy ? { legacy: true } : {}),
        },
        isDemo: ctx.isDemo,
      },
      tx,
    );
    return { row: row!, created: true, feedback };
  }

  /** Results go into an event only while it is planned or in progress; the first one starts it. */
  private async assertEventOpen(
    eventId: string,
    ctx: WriteContext,
    measuredOn: string,
    sameMeasurement: boolean,
  ) {
    const scope = await this.policy.eventFilter(ctx.user, 'results.enter', ctx.tx);
    const [event] = await ctx.tx
      .select({
        status: s.assessmentEvents.status,
        heldOn: s.assessmentEvents.heldOn,
        scheduledOn: s.assessmentEvents.scheduledOn,
      })
      .from(s.assessmentEvents)
      .where(and(eq(s.assessmentEvents.id, eventId), sql`${s.assessmentEvents.deletedAt} is null`, scope))
      .for('update');
    if (!event) throw new NotFoundError('Assessment event');
    if (event.status === 'submitted' || event.status === 'locked')
      throw new RuleViolationError(
        'event_closed',
        'This test day has been submitted. Ask for it to be reopened to add or correct results.',
      );
    const day = event.heldOn ?? (event.status === 'planned' ? measuredOn : event.scheduledOn);
    if (day !== measuredOn && !sameMeasurement) {
      const elapsed = daysBetween(day, measuredOn);
      const window = await this.context.retestWindowDays(ctx.tx);
      if (elapsed < 0 || elapsed > window)
        throw new RuleViolationError(
          'retest_window',
          'Measurement date falls outside the event retest window',
          [{ path: 'measuredOn', message: `Use the test day or a retest within ${window} days` }],
        );
    }
    if (event.status === 'planned' || !event.heldOn)
      await ctx.tx
        .update(s.assessmentEvents)
        .set({
          status: 'in_progress',
          heldOn: day,
          version: sql`${s.assessmentEvents.version} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(s.assessmentEvents.id, eventId));
  }
}
