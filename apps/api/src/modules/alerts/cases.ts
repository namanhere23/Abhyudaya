import { and, asc, desc, eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import {
  addDays,
  checkCaseTransition,
  isOpenCase,
  istToday,
  OPEN_CASE_STATES,
  type CaseSnoozeInput,
  type CaseState,
  type CaseTransitionInput,
  type InterventionInput,
  type InterventionPatch,
  type UsefulnessInput,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { NotFoundError, PreconditionFailedError, RuleViolationError } from '../../lib/errors';
import { athleteScope, institutionInScope } from '../../policy/scope';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';

const CAP = 'cases.manage';
const c = s.cases;

const TRANSITION_MESSAGES: Record<string, string> = {
  illegal_transition: 'A case cannot move to that step from where it is now',
  outcome_required: 'Choose an outcome to resolve the case',
  dismiss_reason_required: 'Choose a reason to dismiss the case',
  follow_up_required:
    '"Recovered" needs a follow-up result: record an assessment after the case opened, or choose another outcome',
};

export interface CaseQuery {
  state?: 'open' | 'closed' | CaseState;
  type?: string;
  mine?: boolean;
  athleteId?: string;
  limit?: number;
}

/** Cases and their workflow (FR-ALR-03…05): who sees them, and the moves people make on them. */
export class CaseService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
  ) {}

  /** Cases the user owns, plus those of athletes or institutions in their scope. */
  async visible(user: AuthUser, ex: DbOrTx = this.db): Promise<SQL> {
    const rule = await this.policy.require(user, CAP, ex);
    const inScope =
      rule === 'own' || rule === 'own_only' || rule === 'self'
        ? sql`${c.athleteId} in (select ${s.athletes.id} from ${s.athletes} where ${athleteScope(user, rule)})`
        : institutionInScope(user, rule, c.institutionId);
    return or(eq(c.ownerUserId, user.userId), inScope)!;
  }

  private async load(user: AuthUser, id: string, ex: DbOrTx) {
    const [row] = await ex
      .select()
      .from(c)
      .where(and(eq(c.id, id), await this.visible(user, ex)));
    if (!row) throw new NotFoundError('Case');
    return row;
  }

  private select() {
    return {
      id: c.id,
      type: c.type,
      state: c.state,
      severity: c.severity,
      subjectType: c.subjectType,
      subjectId: c.subjectId,
      athleteId: c.athleteId,
      athleteName: s.athletes.nameEn,
      athleteNameHi: s.athletes.nameHi,
      humanId: s.athletes.humanId,
      institutionId: c.institutionId,
      institutionName: s.institutions.name,
      institutionNameHi: s.institutions.nameHi,
      typeName: s.alertRules.nameEn,
      typeNameHi: s.alertRules.nameHi,
      reasonEn: s.alerts.reasonEn,
      reasonHi: s.alerts.reasonHi,
      ownerUserId: c.ownerUserId,
      ownerName: s.users.displayName,
      ownerRole: c.ownerRole,
      escalationLevel: c.escalationLevel,
      deadlineAt: c.deadlineAt,
      snoozedUntil: c.snoozedUntil,
      outcomeCode: c.outcomeCode,
      dismissReasonCode: c.dismissReasonCode,
      usefulness: c.usefulness,
      createdAt: c.createdAt,
      closedAt: c.closedAt,
      version: c.version,
      repeats: sql<number>`(select count(*)::int from alerts r where r.case_id = ${c.id} and r.suppressed)`,
    };
  }

  private base(ex: DbOrTx) {
    return ex
      .select(this.select())
      .from(c)
      .innerJoin(s.alerts, eq(s.alerts.id, c.alertId))
      .leftJoin(s.alertRules, eq(s.alertRules.type, c.type))
      .leftJoin(s.athletes, eq(s.athletes.id, c.athleteId))
      .leftJoin(s.institutions, eq(s.institutions.id, c.institutionId))
      .leftJoin(s.users, eq(s.users.id, c.ownerUserId));
  }

  /** The inbox: open cases soonest deadline first; closed ones most recently closed first. */
  async list(user: AuthUser, q: CaseQuery) {
    const states: CaseState[] =
      !q.state || q.state === 'open'
        ? [...OPEN_CASE_STATES]
        : q.state === 'closed'
          ? ['resolved', 'dismissed']
          : [q.state];
    const rows = await this.base(this.db)
      .where(
        and(
          await this.visible(user),
          inArray(c.state, states),
          q.type ? eq(c.type, q.type) : undefined,
          q.mine ? eq(c.ownerUserId, user.userId) : undefined,
          q.athleteId ? eq(c.athleteId, q.athleteId) : undefined,
        ),
      )
      .orderBy(states.some(isOpenCase) ? asc(c.deadlineAt) : desc(c.closedAt))
      .limit(q.limit ?? 200);
    const now = new Date();
    return rows.map((r) => ({
      ...r,
      overdue: isOpenCase(r.state) && r.deadlineAt <= now && !(r.snoozedUntil && r.snoozedUntil > now),
    }));
  }

  async get(user: AuthUser, id: string) {
    await this.load(user, id, this.db);
    const [row] = await this.base(this.db).where(eq(c.id, id));
    const [alert] = await this.db
      .select({
        evidence: s.alerts.evidence,
        ruleVersion: s.alerts.ruleVersion,
        createdAt: s.alerts.createdAt,
      })
      .from(s.alerts)
      .innerJoin(c, eq(c.alertId, s.alerts.id))
      .where(eq(c.id, id));
    const [rule] = await this.db
      .select({ definitionEn: s.alertRules.definitionEn, definitionHi: s.alertRules.definitionHi })
      .from(s.alertRules)
      .where(eq(s.alertRules.type, row!.type));
    const events = await this.db
      .select({
        id: s.caseEvents.id,
        kind: s.caseEvents.kind,
        fromState: s.caseEvents.fromState,
        toState: s.caseEvents.toState,
        note: s.caseEvents.note,
        data: s.caseEvents.data,
        byName: s.users.displayName,
        at: s.caseEvents.createdAt,
      })
      .from(s.caseEvents)
      .leftJoin(s.users, eq(s.users.id, s.caseEvents.byUserId))
      .where(eq(s.caseEvents.caseId, id))
      .orderBy(asc(s.caseEvents.createdAt), asc(s.caseEvents.id));
    const interventions = await this.interventionsOf(id, this.db);
    const now = new Date();
    return {
      ...row!,
      overdue:
        isOpenCase(row!.state) && row!.deadlineAt <= now && !(row!.snoozedUntil && row!.snoozedUntil > now),
      evidence: alert?.evidence ?? {},
      ruleVersion: alert?.ruleVersion ?? 1,
      definitionEn: rule?.definitionEn ?? '',
      definitionHi: rule?.definitionHi ?? '',
      events,
      interventions,
      hasFollowUpResult: await this.hasFollowUp(row!, this.db),
      maxSnoozeDays: await this.config.get<number>('alerts.max_snooze_days'),
    };
  }

  private interventionsOf(caseId: string, ex: DbOrTx) {
    const i = s.interventions;
    return ex
      .select({
        id: i.id,
        typeCode: i.typeCode,
        ownerName: s.users.displayName,
        dueOn: i.dueOn,
        notes: i.notes,
        followUpOn: i.followUpOn,
        followUpResultId: i.followUpResultId,
        status: i.status,
        createdAt: i.createdAt,
        version: i.version,
      })
      .from(i)
      .leftJoin(s.users, eq(s.users.id, i.ownerUserId))
      .where(eq(i.caseId, caseId))
      .orderBy(asc(i.createdAt));
  }

  /** A follow-up result: one linked to an intervention, or an assessment of the athlete after the case opened. */
  private async hasFollowUp(row: { id: string; athleteId: string | null; createdAt: Date }, ex: DbOrTx) {
    const [linked] = await ex
      .select({ id: s.interventions.id })
      .from(s.interventions)
      .where(and(eq(s.interventions.caseId, row.id), sql`${s.interventions.followUpResultId} is not null`))
      .limit(1);
    if (linked) return true;
    if (!row.athleteId) return false;
    const [later] = await ex
      .select({ id: s.results.id })
      .from(s.results)
      .where(
        and(
          eq(s.results.athleteId, row.athleteId),
          eq(s.results.status, 'valid'),
          sql`${s.results.measuredOn} >= ${istToday(row.createdAt)}`,
        ),
      )
      .limit(1);
    return !!later;
  }

  private async assertCode(category: string, code: string, field: string, ex: DbOrTx) {
    const [row] = await ex
      .select({ code: s.reasonCodes.code })
      .from(s.reasonCodes)
      .where(
        and(
          eq(s.reasonCodes.category, category),
          eq(s.reasonCodes.code, code),
          eq(s.reasonCodes.active, true),
        ),
      );
    if (!row)
      throw new RuleViolationError('unknown_code', `Unknown ${field}`, [
        { path: field, message: 'Choose from the list' },
      ]);
  }

  private async event(
    ex: DbOrTx,
    caseId: string,
    user: AuthUser | null,
    kind: string,
    e: { from?: CaseState; to?: CaseState; note?: string | null; data?: Record<string, unknown> } = {},
  ) {
    await ex.insert(s.caseEvents).values({
      caseId,
      byUserId: user?.userId ?? null,
      kind,
      fromState: e.from ?? null,
      toState: e.to ?? null,
      note: e.note ?? null,
      data: e.data ?? null,
    });
  }

  async transition(user: AuthUser, id: string, input: CaseTransitionInput, tx: DbOrTx) {
    const row = await this.load(user, id, tx);
    if (row.version !== input.version) throw new PreconditionFailedError();
    if (input.to === 'resolved' && input.outcomeCode)
      await this.assertCode('case_outcome', input.outcomeCode, 'outcomeCode', tx);
    if (input.to === 'dismissed' && input.dismissReasonCode)
      await this.assertCode('dismiss_reason', input.dismissReasonCode, 'dismissReasonCode', tx);
    const refused = checkCaseTransition(row.state, input.to, {
      outcomeCode: input.outcomeCode,
      dismissReasonCode: input.dismissReasonCode,
      hasFollowUpResult: input.to === 'resolved' ? await this.hasFollowUp(row, tx) : false,
    });
    if (refused) throw new RuleViolationError(refused, TRANSITION_MESSAGES[refused]!);
    const now = new Date();
    const closing = !isOpenCase(input.to);
    const [saved] = await tx
      .update(c)
      .set({
        state: input.to,
        outcomeCode: input.to === 'resolved' ? input.outcomeCode : row.outcomeCode,
        dismissReasonCode: input.to === 'dismissed' ? input.dismissReasonCode : row.dismissReasonCode,
        closedAt: closing ? now : null,
        version: row.version + 1,
        updatedAt: now,
      })
      .where(and(eq(c.id, id), eq(c.version, row.version)))
      .returning({ id: c.id, state: c.state, version: c.version });
    if (!saved) throw new PreconditionFailedError();
    await this.event(tx, id, user, 'transition', {
      from: row.state,
      to: input.to,
      note: input.note,
      data: { outcomeCode: input.outcomeCode ?? null, dismissReasonCode: input.dismissReasonCode ?? null },
    });
    return saved;
  }

  async snooze(user: AuthUser, id: string, input: CaseSnoozeInput, tx: DbOrTx) {
    const row = await this.load(user, id, tx);
    if (row.version !== input.version) throw new PreconditionFailedError();
    if (!isOpenCase(row.state)) throw new RuleViolationError('case_closed', 'This case is closed');
    await this.assertCode('snooze_reason', input.reasonCode, 'reasonCode', tx);
    const max = await this.config.get<number>('alerts.max_snooze_days', tx);
    const today = istToday();
    const latest = istToday(addDays(today, max));
    if (input.until <= today || input.until > latest)
      throw new RuleViolationError(
        'snooze_too_long',
        `Snooze to a date after today and at most ${max} days ahead`,
        [{ path: 'until', message: `Up to ${max} days` }],
      );
    // Snoozed until the end of that day in IST; the deadline moves with it, so escalation waits too.
    const until = new Date(`${input.until}T23:59:59+05:30`);
    const now = new Date();
    const [saved] = await tx
      .update(c)
      .set({
        snoozedUntil: until,
        snoozeReason: input.reasonCode,
        deadlineAt: row.deadlineAt > until ? row.deadlineAt : until,
        version: row.version + 1,
        updatedAt: now,
      })
      .where(and(eq(c.id, id), eq(c.version, row.version)))
      .returning({ id: c.id, state: c.state, version: c.version, snoozedUntil: c.snoozedUntil });
    if (!saved) throw new PreconditionFailedError();
    await this.event(tx, id, user, 'snoozed', {
      note: input.note,
      data: { until: input.until, reasonCode: input.reasonCode },
    });
    return saved;
  }

  /** Plans an intervention; a case not yet planned moves to "Action planned". */
  async addIntervention(user: AuthUser, caseId: string, input: InterventionInput, tx: DbOrTx) {
    const row = await this.load(user, caseId, tx);
    if (!isOpenCase(row.state)) throw new RuleViolationError('case_closed', 'This case is closed');
    await this.assertCode('intervention_type', input.typeCode, 'typeCode', tx);
    const [created] = await tx
      .insert(s.interventions)
      .values({
        caseId,
        typeCode: input.typeCode,
        ownerUserId: user.userId,
        dueOn: input.dueOn ?? null,
        notes: input.notes ?? null,
        followUpOn: input.followUpOn ?? null,
      })
      .returning({ id: s.interventions.id });
    await this.event(tx, caseId, user, 'intervention', {
      data: { typeCode: input.typeCode, interventionId: created!.id },
    });
    if (row.state === 'new' || row.state === 'acknowledged') {
      await tx
        .update(c)
        .set({ state: 'action_planned', version: row.version + 1, updatedAt: new Date() })
        .where(eq(c.id, caseId));
      await this.event(tx, caseId, user, 'transition', { from: row.state, to: 'action_planned' });
    }
    return { id: created!.id };
  }

  async updateIntervention(user: AuthUser, id: string, patch: InterventionPatch, tx: DbOrTx) {
    const i = s.interventions;
    const [row] = await tx.select({ caseId: i.caseId, version: i.version }).from(i).where(eq(i.id, id));
    if (!row) throw new NotFoundError('Intervention');
    await this.load(user, row.caseId, tx);
    if (patch.followUpResultId) {
      const [res] = await tx
        .select({ id: s.results.id })
        .from(s.results)
        .innerJoin(c, eq(c.athleteId, s.results.athleteId))
        .where(and(eq(s.results.id, patch.followUpResultId), eq(c.id, row.caseId)));
      if (!res)
        throw new RuleViolationError('not_this_athlete', 'Link a result of the athlete this case is about', [
          { path: 'followUpResultId', message: 'Another athlete' },
        ]);
    }
    const [saved] = await tx
      .update(i)
      .set({ ...patch, version: row.version + 1, updatedAt: new Date() })
      .where(eq(i.id, id))
      .returning({ id: i.id, status: i.status, version: i.version });
    await this.event(tx, row.caseId, user, 'intervention_updated', {
      data: { interventionId: id, ...patch },
    });
    return saved!;
  }

  async rate(user: AuthUser, id: string, input: UsefulnessInput, tx: DbOrTx) {
    await this.load(user, id, tx);
    await tx
      .update(c)
      .set({ usefulness: input.rating, usefulnessReason: input.reason ?? null, updatedAt: new Date() })
      .where(eq(c.id, id));
    await this.event(tx, id, user, 'rated', { data: { rating: input.rating, reason: input.reason ?? null } });
    return { id, usefulness: input.rating };
  }
}
