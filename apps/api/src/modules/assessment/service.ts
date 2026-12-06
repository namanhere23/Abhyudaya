import { and, eq, sql } from 'drizzle-orm';
import { daysBetween, istToday, plausibilityBand, scoreAttempts, type ResultPayload } from '@khel/core';
import { schema as s } from '@khel/db';
import { NotFoundError, RuleViolationError, ValidationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { CaptureGate } from '../registry/consent';
import type { PolicyService } from '../../policy/service';
import type { WriteContext, WriteOutcome } from '../training/service';

type ResultRow = typeof s.results.$inferSelect;

/** Days a measurement date may run ahead of the server's date (device time zones, midnight entry). */
const FUTURE_TOLERANCE_DAYS = 1;

/**
 * Test results (ASM). Measurements are append-only: a correction is a new row that supersedes the old one
 * (AGENTS.md §3). The server recomputes the recorded value from the attempts with the test's own scoring
 * rule, so a device cannot store a value its attempts do not support.
 */
export class AssessmentService {
  constructor(
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
    private readonly consent: CaptureGate,
  ) {}

  async recordResult(p: ResultPayload, ctx: WriteContext): Promise<WriteOutcome<ResultRow>> {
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

    if (value !== null) {
      const age = daysBetween(athlete.dob, p.measuredOn) / 365.25;
      const band = plausibilityBand(test.plausibility, athlete.sex, age);
      const outside = band && (value < band.min || value > band.max);
      if (outside && !p.confirmedOutlier)
        throw new RuleViolationError(
          'implausible',
          `${value} ${test.unit} is outside the expected range ${band.min}–${band.max}. Re-check it, then confirm.`,
          [{ path: 'attempts', message: `Expected ${band.min}–${band.max} ${test.unit}` }],
        );
    }

    if (p.supersedesId) {
      const [old] = await tx
        .select({ id: s.results.id, athleteId: s.results.athleteId, testCode: s.results.testCode })
        .from(s.results)
        .where(eq(s.results.id, p.supersedesId));
      if (!old || old.athleteId !== p.athleteId || old.testCode !== test.testCode)
        throw new RuleViolationError(
          'bad_correction',
          'A correction must replace a result of the same athlete and test',
        );
    }

    const [row] = await tx
      .insert(s.results)
      .values({
        id: p.id,
        eventId: p.eventId ?? null,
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
      })
      .returning();
    if (p.supersedesId)
      await tx
        .update(s.results)
        .set({ superseded: true, updatedAt: new Date() })
        .where(and(eq(s.results.id, p.supersedesId), sql`not ${s.results.superseded}`));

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
        },
        isDemo: ctx.isDemo,
      },
      tx,
    );
    return { row: row!, created: true };
  }
}
