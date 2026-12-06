import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { EnrolmentChange, EnrolmentCreate } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { NotFoundError, RuleViolationError, ValidationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import { assertPlacement, assertReasonCode } from './common';

type EnrolmentRow = typeof s.enrolments.$inferSelect;

/** Postgres unique violation on the one-active-primary-enrolment index. */
const isActivePrimaryClash = (e: unknown) =>
  /enrolments_one_active_primary/.test(
    String((e as { constraint?: string; message?: string })?.constraint ?? (e as Error)?.message ?? ''),
  );

/**
 * Enrolments (PRD FR-REG-04): athlete × institution × sport × squad, with status history. A change never
 * edits the past: a transfer closes the old enrolment and opens a new one linked to it.
 */
export class EnrolmentService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
  ) {}

  /** Keeps the athlete's primary institution and sport in step with their primary active enrolment. */
  async syncPrimary(athleteId: string, ex: DbOrTx) {
    const [primary] = await ex
      .select()
      .from(s.enrolments)
      .where(
        and(
          eq(s.enrolments.athleteId, athleteId),
          eq(s.enrolments.status, 'active'),
          eq(s.enrolments.isPrimary, true),
          isNull(s.enrolments.deletedAt),
        ),
      )
      .orderBy(asc(s.enrolments.startOn))
      .limit(1);
    if (!primary) return;
    await ex
      .update(s.athletes)
      .set({
        primaryInstitutionId: primary.institutionId,
        primarySportId: primary.sportId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(s.athletes.id, athleteId),
          sql`(${s.athletes.primaryInstitutionId} is distinct from ${primary.institutionId} or ${s.athletes.primarySportId} is distinct from ${primary.sportId})`,
        ),
      );
  }

  private async insert(values: typeof s.enrolments.$inferInsert, ex: DbOrTx): Promise<EnrolmentRow> {
    if (values.isPrimary !== false) {
      const [clash] = await ex
        .select({ id: s.enrolments.id })
        .from(s.enrolments)
        .where(
          and(
            eq(s.enrolments.athleteId, values.athleteId),
            eq(s.enrolments.sportId, values.sportId),
            eq(s.enrolments.status, 'active'),
            eq(s.enrolments.isPrimary, true),
            isNull(s.enrolments.deletedAt),
          ),
        );
      if (clash)
        throw new RuleViolationError(
          'active_enrolment_exists',
          'The athlete already has an active primary enrolment in this sport',
          [{ path: 'sportId', message: 'Transfer or exit the current enrolment first' }],
        );
    }
    try {
      const [row] = await ex.insert(s.enrolments).values(values).returning();
      return row!;
    } catch (e) {
      if (isActivePrimaryClash(e))
        throw new RuleViolationError(
          'active_enrolment_exists',
          'The athlete already has an active primary enrolment in this sport',
        );
      throw e;
    }
  }

  /** A new enrolment (first registration, or a second sport). */
  async add(
    user: AuthUser,
    athleteId: string,
    input: EnrolmentCreate,
    ex: DbOrTx,
    opts: { prechecked?: boolean } = {},
  ): Promise<EnrolmentRow> {
    if (!opts.prechecked) await assertPlacement(this.policy, user, input, ex);
    const row = await this.insert(
      {
        athleteId,
        institutionId: input.institutionId,
        sportId: input.sportId,
        squadId: input.squadId ?? null,
        isPrimary: input.isPrimary,
        residential: input.residential,
        status: 'active',
        startOn: input.startOn,
      },
      ex,
    );
    await this.syncPrimary(athleteId, ex);
    return row;
  }

  async change(user: AuthUser, enrolmentId: string, c: EnrolmentChange) {
    return this.db.transaction(async (tx) => {
      const [cur] = await tx
        .select()
        .from(s.enrolments)
        .where(and(eq(s.enrolments.id, enrolmentId), isNull(s.enrolments.deletedAt)));
      if (!cur) throw new NotFoundError('Enrolment');
      await this.policy.assertAthlete(user, 'athletes.manage', cur.athleteId, tx);
      if (c.effectiveOn < cur.startOn)
        throw new ValidationError('The date is before the enrolment started', [
          { path: 'effectiveOn', message: `On or after ${cur.startOn}` },
        ]);
      const open = cur.status === 'active' || cur.status === 'on_leave';
      if (!open) throw new RuleViolationError('enrolment_closed', 'This enrolment has already ended');

      let next: EnrolmentRow | null = null;
      switch (c.status) {
        case 'on_leave':
        case 'active': {
          if (cur.status === c.status)
            throw new RuleViolationError(
              'no_change',
              `The enrolment is already ${c.status.replace('_', ' ')}`,
            );
          await tx
            .update(s.enrolments)
            .set({ status: c.status, updatedAt: new Date() })
            .where(eq(s.enrolments.id, cur.id));
          break;
        }
        case 'exited': {
          await assertReasonCode(tx, 'exit_reason', c.reasonCode, 'reasonCode');
          await tx
            .update(s.enrolments)
            .set({
              status: 'exited',
              endOn: c.effectiveOn,
              exitReasonCode: c.reasonCode!,
              updatedAt: new Date(),
            })
            .where(eq(s.enrolments.id, cur.id));
          break;
        }
        case 'transferred': {
          const institutionId = c.toInstitutionId ?? cur.institutionId;
          if (institutionId === cur.institutionId && (c.toSquadId ?? null) === cur.squadId)
            throw new ValidationError('Choose where the athlete moves to', [
              { path: 'toInstitutionId', message: 'Choose a new institution or squad' },
            ]);
          await assertPlacement(
            this.policy,
            user,
            { institutionId, sportId: cur.sportId, squadId: c.toSquadId },
            tx,
            {
              institutionId: 'toInstitutionId',
              sportId: 'toInstitutionId',
              squadId: 'toSquadId',
            },
          );
          // Close first so the one-active-primary rule holds for the new row.
          await tx
            .update(s.enrolments)
            .set({
              status: 'transferred',
              endOn: c.effectiveOn,
              exitReasonCode: c.reasonCode ?? 'transferred',
              updatedAt: new Date(),
            })
            .where(eq(s.enrolments.id, cur.id));
          next = await this.insert(
            {
              athleteId: cur.athleteId,
              institutionId,
              sportId: cur.sportId,
              squadId: c.toSquadId ?? null,
              isPrimary: cur.isPrimary,
              residential: cur.residential,
              status: 'active',
              startOn: c.effectiveOn,
            },
            tx,
          );
          await tx.update(s.enrolments).set({ transferredToId: next.id }).where(eq(s.enrolments.id, cur.id));
          break;
        }
      }
      await this.syncPrimary(cur.athleteId, tx);
      return { athleteId: cur.athleteId, enrolmentId: next?.id ?? cur.id };
    });
  }

  /** Full history in date order (FR-REG-04). */
  async history(athleteId: string, ex: DbOrTx = this.db) {
    return ex
      .select({
        id: s.enrolments.id,
        institutionId: s.enrolments.institutionId,
        institutionName: s.institutions.name,
        institutionNameHi: s.institutions.nameHi,
        sportId: s.enrolments.sportId,
        sportName: s.sports.name,
        sportNameHi: s.sports.nameHi,
        squadId: s.enrolments.squadId,
        squadName: sql<string | null>`(select q.name from squads q where q.id = ${s.enrolments.squadId})`,
        isPrimary: s.enrolments.isPrimary,
        residential: s.enrolments.residential,
        status: s.enrolments.status,
        startOn: s.enrolments.startOn,
        endOn: s.enrolments.endOn,
        exitReasonCode: s.enrolments.exitReasonCode,
        transferredToId: s.enrolments.transferredToId,
      })
      .from(s.enrolments)
      .innerJoin(s.institutions, eq(s.institutions.id, s.enrolments.institutionId))
      .innerJoin(s.sports, eq(s.sports.id, s.enrolments.sportId))
      .where(and(eq(s.enrolments.athleteId, athleteId), isNull(s.enrolments.deletedAt)))
      .orderBy(asc(s.enrolments.startOn), asc(s.enrolments.createdAt));
  }
}
