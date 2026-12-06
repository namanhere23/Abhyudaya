import { and, asc, desc, eq, gte, lte, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import {
  istToday,
  type assessmentEventActionSchema,
  type AssessmentEventInput,
  type assessmentEventUpdateSchema,
} from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import { NotFoundError, PreconditionFailedError, RuleViolationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

type EventUpdate = z.infer<typeof assessmentEventUpdateSchema>;
type EventAction = z.infer<typeof assessmentEventActionSchema>['action'];
export type EventStatus = 'planned' | 'in_progress' | 'submitted' | 'locked';

/** Which status each action leaves the event in, and from which statuses it may be taken. */
const TRANSITIONS: Record<EventAction, { from: EventStatus[]; to: EventStatus }> = {
  start: { from: ['planned'], to: 'in_progress' },
  submit: { from: ['planned', 'in_progress'], to: 'submitted' },
  lock: { from: ['submitted'], to: 'locked' },
  reopen: { from: ['submitted'], to: 'in_progress' },
};
/** Locking and reopening are for whoever answers for the institution, not the coach who entered results. */
const SUPERVISOR_ACTIONS: EventAction[] = ['lock', 'reopen'];

const e = s.assessmentEvents;

/** Test days (FR-ASM-03): conditions, who ran them and their progress from planned to locked. */
export class AssessmentEvents {
  constructor(
    private readonly db: DbOrTx,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
  ) {}

  async list(
    user: AuthUser,
    q: { from?: string; to?: string; status?: EventStatus; institutionId?: string; squadId?: string },
  ) {
    const conds: SQL[] = [sql`${e.deletedAt} is null`, await this.policy.eventFilter(user, 'results.view')];
    if (q.from) conds.push(gte(e.scheduledOn, q.from));
    if (q.to) conds.push(lte(e.scheduledOn, q.to));
    if (q.status) conds.push(eq(e.status, q.status));
    if (q.institutionId) conds.push(eq(e.institutionId, q.institutionId));
    if (q.squadId) conds.push(eq(e.squadId, q.squadId));
    return this.rows(and(...conds)!, 200);
  }

  async get(user: AuthUser, id: string, ex: DbOrTx = this.db) {
    await this.policy.assertEvent(user, 'results.view', id, ex);
    const [row] = await this.rows(eq(e.id, id), 1, ex);
    if (!row) throw new NotFoundError('Assessment event');
    return row;
  }

  private async rows(where: SQL, limit: number, ex: DbOrTx = this.db) {
    const counts = sql`(select count(*)::int from results r where r.event_id = ${e.id} and not r.superseded)`;
    const held = sql`(select count(*)::int from results r where r.event_id = ${e.id} and not r.superseded
      and r.exceptional and r.verification not in ('verified', 'rejected'))`;
    const rows = await ex
      .select({
        e,
        institutionName: s.institutions.name,
        squadName: s.squads.name,
        batteryCode: s.batteries.code,
        batteryName: s.batteries.nameEn,
        batteryNameHi: s.batteries.nameHi,
        results: sql<number>`${counts}`,
        held: sql<number>`${held}`,
      })
      .from(e)
      .innerJoin(s.institutions, eq(s.institutions.id, e.institutionId))
      .leftJoin(s.squads, eq(s.squads.id, e.squadId))
      .leftJoin(s.batteries, eq(s.batteries.id, e.batteryId))
      .where(where)
      .orderBy(desc(e.scheduledOn), asc(s.institutions.name))
      .limit(limit);
    return rows.map((r) => ({
      id: r.e.id,
      institutionId: r.e.institutionId,
      institutionName: r.institutionName,
      squadId: r.e.squadId,
      squadName: r.squadName,
      batteryId: r.e.batteryId,
      batteryCode: r.batteryCode,
      batteryName: r.batteryName,
      batteryNameHi: r.batteryNameHi,
      name: r.e.name,
      scheduledOn: r.e.scheduledOn,
      heldOn: r.e.heldOn,
      surface: r.e.surface,
      indoor: r.e.indoor,
      temperatureC: r.e.temperatureC,
      timingMethod: r.e.timingMethod,
      administratorUserId: r.e.administratorUserId,
      status: r.e.status,
      version: r.e.version,
      results: r.results,
      held: r.held,
    }));
  }

  /** Plans a test day. A retried create with the same id returns the event already made. */
  async create(user: AuthUser, input: AssessmentEventInput, tx: DbOrTx) {
    const [dup] = await tx.select({ id: e.id }).from(e).where(eq(e.id, input.id));
    if (dup) return this.get(user, input.id, tx);
    await this.policy.assertInstitution(user, 'assessments.manage', input.institutionId, tx);
    if (input.squadId) {
      await this.policy.assertSquad(user, 'assessments.manage', input.squadId, tx);
      const [squad] = await tx
        .select({ institutionId: s.squads.institutionId })
        .from(s.squads)
        .where(eq(s.squads.id, input.squadId));
      if (squad?.institutionId !== input.institutionId)
        throw new RuleViolationError('squad_elsewhere', 'This squad belongs to another institution', [
          { path: 'squadId', message: 'Choose a squad of this institution' },
        ]);
    } else if ((await this.policy.ruleFor(user.role, 'assessments.manage', tx)) === 'own') {
      // A coach's scope is their squads: a whole-institution test day is for the institution's staff.
      throw new RuleViolationError('squad_required', 'Choose one of your squads for the test day', [
        { path: 'squadId', message: 'Required' },
      ]);
    }
    if (input.batteryId) await this.assertBattery(input.batteryId, tx);
    await tx.insert(e).values({
      id: input.id,
      institutionId: input.institutionId,
      squadId: input.squadId ?? null,
      batteryId: input.batteryId ?? null,
      name: input.name ?? null,
      scheduledOn: input.scheduledOn,
      surface: input.surface ?? null,
      indoor: input.indoor ?? null,
      temperatureC: input.temperatureC ?? null,
      timingMethod: input.timingMethod ?? null,
      administratorUserId: user.userId,
      isDemo: false,
    });
    await this.log(user, 'assessment_event.create', input.id, { ...input }, tx);
    return this.get(user, input.id, tx);
  }

  /** Changes the conditions or date. Not once the event is locked. */
  async update(user: AuthUser, id: string, patch: EventUpdate, tx: DbOrTx) {
    await this.policy.assertEvent(user, 'assessments.manage', id, tx);
    const [row] = await tx.select().from(e).where(eq(e.id, id)).for('update');
    if (!row) throw new NotFoundError('Assessment event');
    if (row.version !== patch.version) throw new PreconditionFailedError();
    if (row.status === 'locked')
      throw new RuleViolationError('event_locked', 'A locked test day cannot be changed');
    const { version: _v, ...fields } = patch;
    if (fields.batteryId) await this.assertBattery(fields.batteryId, tx);
    const changes = Object.fromEntries(
      Object.entries(fields)
        .filter(
          ([k, v]) => v !== undefined && JSON.stringify(row[k as keyof typeof row]) !== JSON.stringify(v),
        )
        .map(([k, v]) => [k, { from: row[k as keyof typeof row], to: v }]),
    );
    if (Object.keys(changes).length) {
      await tx
        .update(e)
        .set({ ...fields, version: row.version + 1, updatedAt: new Date() })
        .where(eq(e.id, id));
      await this.log(user, 'assessment_event.update', id, { changes }, tx);
    }
    return this.get(user, id, tx);
  }

  /** Start, submit, lock or reopen. Submitting needs at least one result; lock and reopen are supervisors'. */
  async act(user: AuthUser, id: string, action: EventAction, tx: DbOrTx) {
    await this.policy.assertEvent(user, 'assessments.manage', id, tx);
    if (
      SUPERVISOR_ACTIONS.includes(action) &&
      (await this.policy.ruleFor(user.role, 'assessments.manage', tx)) === 'own'
    )
      throw new RuleViolationError(
        'supervisor_only',
        'The institution head or test administrator locks and reopens test days',
      );
    const [row] = await tx.select().from(e).where(eq(e.id, id)).for('update');
    if (!row) throw new NotFoundError('Assessment event');
    const t = TRANSITIONS[action];
    if (!t.from.includes(row.status))
      throw new RuleViolationError(
        'bad_transition',
        `A test day that is ${row.status.replace('_', ' ')} cannot be ${action}ed`,
      );
    if (action === 'submit') {
      const [{ n } = { n: 0 }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(s.results)
        .where(and(eq(s.results.eventId, id), eq(s.results.superseded, false)));
      if (!n) throw new RuleViolationError('no_results', 'Record at least one result before submitting');
    }
    await tx
      .update(e)
      .set({
        status: t.to,
        heldOn: row.heldOn ?? (action === 'start' || action === 'submit' ? istToday() : null),
        version: row.version + 1,
        updatedAt: new Date(),
      })
      .where(eq(e.id, id));
    await this.log(user, `assessment_event.${action}`, id, { from: row.status, to: t.to }, tx);
    return this.get(user, id, tx);
  }

  private async assertBattery(id: string, tx: DbOrTx) {
    const [b] = await tx.select({ id: s.batteries.id }).from(s.batteries).where(eq(s.batteries.id, id));
    if (!b) throw new NotFoundError('Battery');
  }

  private log(user: AuthUser, action: string, id: string, details: Record<string, unknown>, tx: DbOrTx) {
    return this.audit.append(
      {
        actorUserId: user.userId,
        actorRole: user.role,
        action,
        objectType: 'assessment_event',
        objectId: id,
        details,
      },
      tx,
    );
  }
}
