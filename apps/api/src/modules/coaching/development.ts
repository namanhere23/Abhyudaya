import { and, asc, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import {
  addDays,
  istToday,
  type CoachNoteInput,
  type CoachRequestInput,
  type DevelopmentPlanInput,
  type RequestDecision,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { translate } from '@khel/i18n';
import { ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import { resolveOwner } from '../alerts/routing';
import type { ConfigService } from '../config/service';
import type { NotificationService } from '../notifications/service';
import { istDate, rowsOf } from '../talent/sql';
import { coachAccess } from './reviews';

const DECIDER = 'district_officer';

interface CoachFacts {
  id: string;
  userId: string | null;
  nameEn: string;
  nameHi: string | null;
  institutionId: string;
  districtId: string;
}

/**
 * The supportive side of the review (PRD §10.7): context notes (FR-COA-03), development plans with owned,
 * dated actions (FR-COA-04) and coach requests decided with a reason (FR-COA-06).
 */
export class CoachDevelopment {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationService,
  ) {}

  private async coach(ex: DbOrTx, coachId: string): Promise<CoachFacts> {
    const [row] = await rowsOf<CoachFacts>(
      ex,
      sql`select c.id, c.user_id "userId", c.name_en "nameEn", c.name_hi "nameHi",
        c.primary_institution_id "institutionId", i.district_id "districtId"
      from coaches c join institutions i on i.id = c.primary_institution_id where c.id = ${coachId}`,
    );
    if (!row) throw new NotFoundError('Coach');
    return row;
  }

  /* --------------------------------- notes --------------------------------- */

  async addNote(user: AuthUser, coachId: string, input: CoachNoteInput) {
    const access = await coachAccess(this.db, this.policy, user, 'coach_dev.self', coachId);
    if (!access.own) throw new ForbiddenError();
    const [row] = await this.db
      .insert(s.coachNotes)
      .values({ coachId, text: input.text, periodEnd: input.periodEnd ?? null, createdBy: user.userId })
      .returning({ id: s.coachNotes.id });
    return row!;
  }

  /* --------------------------------- plans --------------------------------- */

  async plans(user: AuthUser, coachId: string, now = new Date()) {
    await coachAccess(this.db, this.policy, user, 'coach_dev.view', coachId);
    const plans = await this.db
      .select()
      .from(s.developmentPlans)
      .where(eq(s.developmentPlans.coachId, coachId))
      .orderBy(desc(s.developmentPlans.reviewPeriodEnd), desc(s.developmentPlans.createdAt));
    const actions = plans.length
      ? await this.db
          .select({
            a: s.planActions,
            ownerName: s.users.displayName,
          })
          .from(s.planActions)
          .leftJoin(s.users, eq(s.users.id, s.planActions.ownerUserId))
          .where(
            inArray(
              s.planActions.planId,
              plans.map((p) => p.id),
            ),
          )
          .orderBy(asc(s.planActions.dueOn))
      : [];
    const today = istToday(now);
    return plans.map((p) => ({
      id: p.id,
      reviewPeriodEnd: p.reviewPeriodEnd,
      agreedOn: p.agreedOn,
      status: p.status,
      actions: actions
        .filter((x) => x.a.planId === p.id)
        .map(({ a, ownerName }) => ({
          id: a.id,
          type: a.type,
          description: a.description,
          ownerUserId: a.ownerUserId,
          ownerName,
          dueOn: a.dueOn,
          status: a.status,
          completedOn: a.completedOn,
          overdue: a.status === 'open' && a.dueOn < today,
        })),
    }));
  }

  /** Records the plan agreed at the review meeting and tells the coach (FR-COA-04). */
  async createPlan(user: AuthUser, coachId: string, input: DevelopmentPlanInput, now = new Date()) {
    await this.policy.assertCoach(user, 'coach_dev.manage', coachId);
    return this.db.transaction(async (tx) => {
      const coach = await this.coach(tx, coachId);
      const [plan] = await tx
        .insert(s.developmentPlans)
        .values({
          coachId,
          reviewPeriodEnd: input.reviewPeriodEnd,
          agreedOn: istToday(now),
          agreedBy: user.userId,
          status: 'agreed',
        })
        .returning({ id: s.developmentPlans.id });
      await tx.insert(s.planActions).values(
        input.actions.map((a) => ({
          planId: plan!.id,
          type: a.type,
          description: a.description,
          ownerUserId: a.ownerUserId ?? coach.userId,
          dueOn: a.dueOn,
        })),
      );
      if (coach.userId)
        await this.notifications.notify(
          coach.userId,
          'coach_plan_new',
          () => ({ count: input.actions.length }),
          { link: '/coaching/me', institutionId: coach.institutionId, data: { planId: plan!.id } },
          tx,
          now,
        );
      return { id: plan!.id, actions: input.actions.length };
    });
  }

  /** An action is closed by its owner, the coach, or an official managing the coach. */
  async updateAction(user: AuthUser, actionId: string, status: 'done' | 'cancelled', now = new Date()) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ a: s.planActions, coachId: s.developmentPlans.coachId })
        .from(s.planActions)
        .innerJoin(s.developmentPlans, eq(s.developmentPlans.id, s.planActions.planId))
        .where(eq(s.planActions.id, actionId));
      if (!row) throw new NotFoundError('Plan action');
      const manages = !!(await this.policy.ruleFor(user.role, 'coach_dev.manage', tx));
      if (manages) await this.policy.assertCoach(user, 'coach_dev.manage', row.coachId, tx);
      else if (row.a.ownerUserId !== user.userId) {
        const access = await coachAccess(tx, this.policy, user, 'coach_dev.self', row.coachId);
        if (!access.own) throw new ForbiddenError();
      }
      if (row.a.status !== 'open') throw new ConflictError('This action is already closed');
      await tx
        .update(s.planActions)
        .set({ status, completedOn: status === 'done' ? istToday(now) : null, updatedAt: now })
        .where(eq(s.planActions.id, actionId));
      const [open] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(s.planActions)
        .where(and(eq(s.planActions.planId, row.a.planId), eq(s.planActions.status, 'open')));
      if (!open?.n)
        await tx
          .update(s.developmentPlans)
          .set({ status: 'completed', updatedAt: now })
          .where(eq(s.developmentPlans.id, row.a.planId));
      return { id: actionId, status, planCompleted: !open?.n };
    });
  }

  /** Open actions past their due date for coaches in scope: the district dashboard's list (FR-COA-04). */
  async overdueActions(user: AuthUser, now = new Date()) {
    const scope = await this.policy.coachFilter(user, 'coach_dev.manage');
    return this.db
      .select({
        id: s.planActions.id,
        planId: s.planActions.planId,
        coachId: s.coaches.id,
        coachHumanId: s.coaches.humanId,
        coachNameEn: s.coaches.nameEn,
        coachNameHi: s.coaches.nameHi,
        type: s.planActions.type,
        description: s.planActions.description,
        ownerName: s.users.displayName,
        dueOn: s.planActions.dueOn,
      })
      .from(s.planActions)
      .innerJoin(s.developmentPlans, eq(s.developmentPlans.id, s.planActions.planId))
      .innerJoin(s.coaches, eq(s.coaches.id, s.developmentPlans.coachId))
      .leftJoin(s.users, eq(s.users.id, s.planActions.ownerUserId))
      .where(and(eq(s.planActions.status, 'open'), lt(s.planActions.dueOn, istToday(now)), scope))
      .orderBy(asc(s.planActions.dueOn));
  }

  /* -------------------------------- requests -------------------------------- */

  /** A coach's request goes to their district officer, who has `decisionDays` to decide (FR-COA-06). */
  async createRequest(user: AuthUser, coachId: string, input: CoachRequestInput, now = new Date()) {
    const access = await coachAccess(this.db, this.policy, user, 'coach_dev.self', coachId);
    if (!access.own) throw new ForbiddenError();
    return this.db.transaction(async (tx) => {
      const coach = await this.coach(tx, coachId);
      const [row] = await tx
        .insert(s.coachRequests)
        .values({ coachId, type: input.type, justification: input.justification })
        .returning({ id: s.coachRequests.id, status: s.coachRequests.status });
      const { decisionDays } = await this.config.get<{ decisionDays: number }>('coaching.requests', tx);
      const ladder = await this.config.get<string[]>('alerts.escalation_ladder', tx);
      const owner = await resolveOwner(
        tx,
        DECIDER,
        { athleteId: null, institutionId: coach.institutionId, districtId: coach.districtId },
        ladder,
      );
      if (owner)
        await this.notifications.notify(
          owner.userId,
          'coach_request_new',
          (l) => ({
            coach: l === 'hi' ? (coach.nameHi ?? coach.nameEn) : coach.nameEn,
            deadline: istDate(addDays(now, decisionDays)),
          }),
          { link: '/coaching/requests', institutionId: coach.institutionId, data: { requestId: row!.id } },
          tx,
          now,
        );
      return row!;
    });
  }

  async requests(user: AuthUser, q: { status?: 'submitted' | 'approved' | 'rejected' }, now = new Date()) {
    const manages = await this.policy.ruleFor(user.role, 'coach_dev.manage');
    const scope = manages
      ? await this.policy.coachFilter(user, 'coach_dev.manage')
      : await this.policy.coachFilter(user, 'coach_dev.self');
    const { decisionDays } = await this.config.get<{ decisionDays: number }>('coaching.requests');
    const rows = await this.db
      .select({
        r: s.coachRequests,
        coachHumanId: s.coaches.humanId,
        coachNameEn: s.coaches.nameEn,
        coachNameHi: s.coaches.nameHi,
        decidedByName: s.users.displayName,
      })
      .from(s.coachRequests)
      .innerJoin(s.coaches, eq(s.coaches.id, s.coachRequests.coachId))
      .leftJoin(s.users, eq(s.users.id, s.coachRequests.decidedBy))
      .where(and(scope, q.status ? eq(s.coachRequests.status, q.status) : undefined))
      .orderBy(desc(s.coachRequests.createdAt));
    return rows.map(({ r, ...x }) => {
      const dueAt = addDays(r.createdAt, decisionDays);
      return {
        id: r.id,
        coachId: r.coachId,
        ...x,
        type: r.type,
        justification: r.justification,
        status: r.status,
        decisionReason: r.decisionReason,
        decidedAt: r.decidedAt,
        createdAt: r.createdAt,
        dueAt,
        overdue: r.status === 'submitted' && dueAt < now,
      };
    });
  }

  async decide(user: AuthUser, requestId: string, input: RequestDecision, now = new Date()) {
    return this.db.transaction(async (tx) => {
      const [req] = await tx.select().from(s.coachRequests).where(eq(s.coachRequests.id, requestId));
      if (!req) throw new NotFoundError('Request');
      await this.policy.assertCoach(user, 'coach_dev.manage', req.coachId, tx);
      if (req.status !== 'submitted') throw new ConflictError('This request has already been decided');
      await tx
        .update(s.coachRequests)
        .set({
          status: input.decision,
          decisionReason: input.reason,
          decidedBy: user.userId,
          decidedAt: now,
          updatedAt: now,
        })
        .where(eq(s.coachRequests.id, requestId));
      const coach = await this.coach(tx, req.coachId);
      if (coach.userId)
        await this.notifications.notify(
          coach.userId,
          'coach_request_decided',
          (l) => ({
            type: translate(l, `coaching.request.type.${req.type}`),
            decision: translate(l, `coaching.request.status.${input.decision}`),
            reason: input.reason,
          }),
          { link: '/coaching/me', institutionId: coach.institutionId, data: { requestId } },
          tx,
          now,
        );
      return { id: requestId, status: input.decision };
    });
  }
}
