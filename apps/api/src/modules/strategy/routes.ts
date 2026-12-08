import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { and, desc, eq, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { canonicalJson, type StrategyReport } from '@khel/core';
import { analyseStrategy, isoDate, istToday, strategyObjective, uuidv7 } from '@khel/core';
import { schema as s } from '@khel/db';
import { CompetitionCalendar } from '../competition/calendar';
import { planningMarks } from '../competition/strategy-reads';
import { ConflictError, NotFoundError, ValidationError } from '../../lib/errors';
import type { AuthUser } from '../../policy/types';
import { explain } from './meta';
import { workflow } from './workflow';
import { taskRoutes } from './tasks';
import { runRoutes } from './runs';
import { planningEnabled } from './access';
import { campResources } from '../registry/strategy-resources';
import { planningCoverage } from '../registry/strategy-cohort';

export async function strategyRoutes(app: FastifyInstance) {
  const api = app.withTypeProvider<ZodTypeProvider>(),
    { db, policy, audit, env } = app.services;
  const table = s.strategyRevisions,
    calendar = new CompetitionCalendar(db, policy, audit);
  const owned = (u: AuthUser) => and(eq(table.ownerId, u.userId), eq(table.positionId, u.positionId));
  const route = { permission: 'strategy.plan', audit: { object: 'strategy', sensitive: true } };
  const schema = { tags: ['strategy'], security: [{ bearer: [] }] };
  // This hook is scoped to this Fastify registration.
  api.addHook('preHandler', async (req, reply) => {
    reply.header('cache-control', 'private, no-store');
    if (!req.user || !(await planningEnabled(app.services, req.user)))
      throw new NotFoundError('Competition planning');
  });
  api.get('/strategy/revisions', {
    config: route,
    schema,
    handler: async (req) =>
      db
        .select({
          id: table.id,
          planId: table.planId,
          revision: table.revision,
          label: table.label,
          objective: table.objective,
          hasBaseline: sql<boolean>`${table.evidence} is not null`,
        })
        .from(table)
        .where(owned(req.user!))
        .orderBy(desc(table.createdAt))
        .limit(100),
  });
  const input = z
    .object({
      objective: strategyObjective,
      focus: z.enum(['target', 'evidence', 'resources']).default('target'),
      useMeta: z.boolean().default(false),
    })
    .strict();
  api.get('/strategy/resources/:sportId', {
    config: route,
    schema: { ...schema, params: z.object({ sportId: z.uuid() }) },
    handler: (req) => campResources(db, policy, req.user!, req.params.sportId),
  });
  function hash(report: StrategyReport) {
    return createHash('sha256').update(canonicalJson(report)).digest('hex');
  }
  async function evaluate(
    u: AuthUser,
    o: z.infer<typeof strategyObjective>,
    snapshot?: { resultIds: string[]; cutoff: string },
  ) {
    await policy.require(u, 'competitions.view');
    const meet = await calendar.get(u, o.competitionId);
    if (meet.status !== 'approved' || meet.headToHead)
      throw new ValidationError('Select an approved measured-event competition');
    const camps = o.categories.flatMap((c) => (c.camp ? [c.camp] : []));
    if (camps.length) {
      const resources = await campResources(db, policy, u, meet.sportId);
      for (const camp of camps) {
        const coach = resources.coaches.find((x) => x.id === camp.coachId);
        if (
          !coach ||
          !resources.venues.some(
            (v) => v.id === camp.facilityId && v.institutionId === coach.institutionId,
          ) ||
          camp.on >= meet.startOn
        )
          throw new ValidationError(
            'Choose an available coach and venue at the same institution before the meet',
          );
      }
    }
    const today = isoDate(istToday(new Date()));
    const cutoff = snapshot?.cutoff ?? (meet.startOn < today ? meet.startOn : today);
    const marks = await planningMarks(db, policy, u, o, meet, env.JWT_SECRET, cutoff);
    const retained = snapshot ? new Set(snapshot.resultIds) : undefined;
    const inputs = retained ? marks.filter((m) => retained.has(m.resultId)) : marks;
    const coverage = await planningCoverage(db, policy, u, o, meet.sportId);
    const report = analyseStrategy(o, inputs, coverage);
    const contributors = new Set(
      report.categories.flatMap((c) =>
        c.rows.map((r) => r.subject + '|' + c.category.eventId + '|' + c.category.ageCategory),
      ),
    );
    const resultIds = inputs
      .filter((m) => contributors.has(m.subject + '|' + m.eventId + '|' + m.ageCategory))
      .map((m) => m.resultId);
    return { report, evidence: { version: 1 as const, cutoff, resultIds, digest: hash(report) } };
  }
  async function checked(u: AuthUser, o: z.infer<typeof strategyObjective>) {
    return (await evaluate(u, o)).report;
  }
  api.get('/strategy/revisions/:id/baseline', {
    config: route,
    schema: { ...schema, params: z.object({ id: z.uuid() }) },
    handler: async (req) => {
      const [row] = await db
        .select()
        .from(table)
        .where(and(owned(req.user!), eq(table.id, req.params.id)));
      if (!row || !row.evidence) throw new NotFoundError('Saved evidence');
      const { report, evidence } = await evaluate(req.user!, row.objective, row.evidence);
      if (row.evidence.version !== evidence.version || row.evidence.digest !== evidence.digest)
        throw new ConflictError('Saved evidence changed or access was withdrawn');
      req.auditContext = { objectId: row.id };
      return { report, explanation: await explain(report, 'evidence', { ...env, META_API_KEY: '' }) };
    },
  });
  runRoutes(app, evaluate);
  workflow(app, checked);
  taskRoutes(app);
  api.post('/strategy/analyse', {
    config: route,
    schema: { ...schema, body: input },
    handler: async (req) => {
      const report = await checked(req.user!, req.body.objective);
      const explanation = await explain(
        report,
        req.body.focus,
        req.body.useMeta ? env : { ...env, META_API_KEY: '' },
      );
      if (req.body.useMeta && explanation.mode === 'meta') {
        const fresh = await checked(req.user!, req.body.objective);
        if (hash(fresh) !== hash(report))
          throw new ConflictError('Evidence changed during explanation; analyse again');
      }
      return { report, explanation };
    },
  });
  api.post('/strategy/revisions', {
    config: route,
    schema: {
      ...schema,
      body: z
        .object({
          label: z.string().trim().min(1).max(100),
          objective: strategyObjective,
          parentId: z.uuid().optional(),
        })
        .strict(),
    },
    handler: async (req, reply) => {
      const u = req.user!,
        b = req.body;
      const meet = await calendar.get(u, b.objective.competitionId);
      if (meet.startOn < istToday() || b.objective.categories.some((c) => c.camp && c.camp.on < istToday()))
        throw new ValidationError('Choose an upcoming competition and camp');
      const { evidence } = await evaluate(u, b.objective);
      const [parent] = b.parentId
        ? await db
            .select()
            .from(table)
            .where(and(owned(u), eq(table.id, b.parentId)))
        : [];
      if (b.parentId && !parent) throw new NotFoundError('Revision');
      if (parent && parent.competitionId !== b.objective.competitionId)
        throw new ValidationError('Competition differs from parent');
      const [saved] = await db
        .insert(table)
        .values({
          ownerId: u.userId,
          positionId: u.positionId,
          planId: parent?.planId ?? uuidv7(),
          competitionId: b.objective.competitionId,
          label: b.label,
          objective: b.objective,
          evidence,
          revision: (parent?.revision ?? 0) + 1,
        })
        .onConflictDoNothing()
        .returning({ id: table.id, planId: table.planId, revision: table.revision });
      if (!saved) throw new ConflictError('A newer revision exists. Reload the plan.');
      req.auditContext = { objectId: saved.id };
      return reply.code(201).send(saved);
    },
  });
}
