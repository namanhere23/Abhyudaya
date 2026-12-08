import { and, eq, desc, gt, isNull, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { istToday } from '@khel/core';
import { schema as s } from '@khel/db';
import { athleteScope } from '../../policy/scope';
import type { AuthUser } from '../../policy/types';
import { ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { planningMarks } from '../competition/strategy-reads';
import { planningEnabled } from './access';
import { comparableRetest } from '../assessment/strategy-evidence';

export function taskRoutes(app: FastifyInstance) {
  const { db, policy, env } = app.services,
    api = app.withTypeProvider<ZodTypeProvider>();
  const t = s.strategyTasks,
    r = s.strategyReviews,
    v = s.strategyRevisions,
    p = s.positions,
    a = s.athletes,
    b = s.competitionResults,
    m = s.competitions;
  const config = { permission: 'strategy.plan', audit: { object: 'strategy_task', sensitive: true } };
  async function inbox(user: AuthUser, id?: string) {
    const scope = await Promise.all(
      ['strategy.plan', 'athletes.view', 'results.view', 'competitions.view'].map(async (cap) =>
        athleteScope(user, await policy.require(user, cap)),
      ),
    );
    const tasks = await db
      .select({ task: t, review: r, revision: v, position: p, meet: m })
      .from(t)
      .innerJoin(r, and(eq(r.id, t.reviewId), eq(r.state, 'approved')))
      .innerJoin(v, eq(v.id, r.revisionId))
      .innerJoin(m, and(eq(m.id, v.competitionId), eq(m.status, 'approved'), isNull(m.deletedAt)))
      .innerJoin(
        p,
        and(
          eq(p.id, v.positionId),
          eq(p.holderUserId, v.ownerId),
          eq(p.isActive, true),
          or(isNull(p.expiresAt), gt(p.expiresAt, new Date())),
        ),
      )
      .innerJoin(b, eq(b.id, t.resultId))
      .innerJoin(a, eq(a.id, b.athleteId))
      .where(
        and(
          ...scope,
          id ? eq(t.id, id) : undefined,
          isNull(a.deletedAt),
          sql`${a.consentPurposes} @> '["development_monitoring"]'::jsonb`,
        ),
      )
      .orderBy(desc(t.createdAt), t.id)
      .limit(100);
    const groups = new Map<string, Awaited<ReturnType<typeof planningMarks>>>();
    const items = [];
    for (const { task, review, revision, position, meet } of tasks) {
      let marks = groups.get(revision.id);
      if (!marks) {
        const actor = {
          ...user,
          demo: position.isDemo,
          positionId: position.id,
          userId: revision.ownerId,
          role: position.role,
          scopeLevel: position.scopeLevel,
          scopeId: position.scopeId,
        };
        if (!(await planningEnabled(app.services, actor))) continue;
        if (
          !(
            await Promise.all(
              ['strategy.plan', 'results.view', 'athletes.view', 'competitions.view'].map((cap) =>
                policy.ruleFor(actor.role, cap),
              ),
            )
          ).every(Boolean)
        )
          continue;
        marks = await planningMarks(
          db,
          policy,
          actor,
          revision.objective,
          meet,
          env.JWT_SECRET,
          istToday() < meet.startOn ? istToday() : meet.startOn,
          true,
        );
        groups.set(revision.id, marks);
      }
      const baseline = marks.find((x) => x.resultId === task.resultId);
      if (!baseline) continue;
      const follow = marks
        .filter(
          (x) =>
            x.subject === baseline.subject &&
            x.eventId === baseline.eventId &&
            x.ageCategory === baseline.ageCategory &&
            x.unit === baseline.unit &&
            x.observedOn > baseline.observedOn &&
            x.observedOn >= istToday(task.createdAt),
        )
        .sort((a, b) => b.observedOn.localeCompare(a.observedOn) || b.resultId.localeCompare(a.resultId));
      const completed = follow.find((x) => x.resultId === task.completedResultId);
      const next = completed ?? follow[0];
      const retest =
        task.assessmentId && !completed
          ? await comparableRetest(
              db,
              task.assessmentId,
              istToday(task.createdAt),
              istToday() < meet.startOn ? istToday() : meet.startOn,
              scope,
              task.completedResultId,
            )
          : null;
      if (retest && (retest.completed || !next)) {
        items.push({
          id: task.id,
          label: revision.label,
          dueOn: review.dueOn,
          subject: baseline.subject,
          ...retest,
        });
        continue;
      }
      items.push({
        id: task.id,
        label: revision.label,
        code: null,
        dueOn: review.dueOn,
        subject: baseline.subject,
        baseline: baseline.value,
        unit: baseline.unit,
        observedOn: baseline.observedOn,
        completed: !!completed,
        followup: next
          ? {
              resultId: next.resultId,
              value: next.value,
              date: next.observedOn,
              improvement: Number(
                ((next.value - baseline.value) * (baseline.direction === 'higher' ? 1 : -1)).toFixed(6),
              ),
            }
          : null,
      });
    }
    return items;
  }
  api.get('/strategy/tasks', { config, handler: (req) => inbox(req.user!) });
  api.get('/strategy/tasks/:id/athlete', {
    config,
    schema: { params: z.object({ id: z.uuid() }) },
    handler: async (req) => {
      if (req.user!.role !== 'coach') throw new ForbiddenError();
      const [visible] = await inbox(req.user!, req.params.id);
      if (!visible) throw new NotFoundError('Milestone');
      const [row] = await db
        .select({ athleteId: a.id })
        .from(t)
        .innerJoin(b, eq(t.resultId, b.id))
        .innerJoin(a, eq(a.id, b.athleteId))
        .where(
          and(
            eq(t.id, visible.id),
            athleteScope(req.user!, 'own'),
            isNull(a.deletedAt),
            sql`${a.consentPurposes} @> '["development_monitoring"]'::jsonb`,
          ),
        );
      if (!row) throw new NotFoundError('Athlete');
      req.auditContext = { objectId: visible.id };
      return row;
    },
  });
  api.post('/strategy/tasks/:id/complete', {
    config,
    schema: { params: z.object({ id: z.uuid() }) },
    handler: async (req) => {
      const [item] = await inbox(req.user!, req.params.id);
      if (!item) throw new NotFoundError('Milestone');
      if (!item.followup) throw new ConflictError('A newer comparable verified final is required');
      await db
        .update(t)
        .set({ completedResultId: item.followup.resultId, updatedAt: new Date() })
        .where(eq(t.id, item.id));
      req.auditContext = { objectId: item.id };
      return { completed: true };
    },
  });
}
