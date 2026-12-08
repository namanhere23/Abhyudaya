import { and, asc, desc, eq, lt, or } from 'drizzle-orm';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { schema as s } from '@khel/db';
import { uuidv7, type StrategyObjective, type StrategyReport } from '@khel/core';
import type { AuthUser } from '../../policy/types';
import { ConflictError, NotFoundError } from '../../lib/errors';
import { planningEnabled } from './access';
import { explain } from './meta';

type Evidence = NonNullable<typeof s.strategyRevisions.$inferSelect.evidence>;
type Evaluate = (
  u: AuthUser,
  o: StrategyObjective,
  snapshot?: Evidence,
) => Promise<{ report: StrategyReport; evidence: Evidence }>;
/** A saved revision can be refreshed across browser sessions or an API restart. */
export function runRoutes(app: FastifyInstance, evaluate: Evaluate) {
  const api = app.withTypeProvider<ZodTypeProvider>(),
    { db, env, policy } = app.services;
  const runs = s.strategyRuns,
    rev = s.strategyRevisions,
    pos = s.positions;
  const params = z.object({ id: z.uuid() }),
    config = { permission: 'strategy.plan', audit: { object: 'strategy_run', sensitive: true } };
  const eligible = () =>
    or(eq(runs.state, 'queued'), and(eq(runs.state, 'running'), lt(runs.leaseUntil, new Date())));
  const owner = (u: AuthUser) => and(eq(rev.ownerId, u.userId), eq(rev.positionId, u.positionId));
  let inFlight: Promise<void> | undefined,
    closed = false;
  async function drain() {
    while (!closed) {
      const [pending] = await db
        .select({ id: runs.id })
        .from(runs)
        .where(eligible())
        .orderBy(asc(runs.createdAt))
        .limit(1);
      if (!pending) return;
      const lease = uuidv7();
      const [job] = await db
        .update(runs)
        .set({ lease, leaseUntil: new Date(Date.now() + 60000), state: 'running', updatedAt: new Date() })
        .where(and(eq(runs.id, pending.id), eligible()))
        .returning();
      if (!job) continue;
      const held = and(eq(runs.id, job.id), eq(runs.lease, lease), eq(runs.state, 'running'));
      try {
        const [r] = await db
          .select({ revision: rev, position: pos })
          .from(rev)
          .innerJoin(pos, eq(pos.id, rev.positionId))
          .where(eq(rev.id, job.revisionId));
        if (
          !r ||
          !r.position.isActive ||
          r.position.holderUserId !== r.revision.ownerId ||
          (r.position.expiresAt && r.position.expiresAt <= new Date())
        )
          throw new NotFoundError('Position');
        const actor: AuthUser = {
          userId: r.revision.ownerId,
          positionId: r.position.id,
          role: r.position.role,
          scopeLevel: r.position.scopeLevel,
          scopeId: r.position.scopeId,
          demo: r.position.isDemo,
          deviceId: null,
        };
        await policy.require(actor, 'strategy.plan');
        if (!(await planningEnabled(app.services, actor))) throw new NotFoundError('Planning');
        const { evidence } = await evaluate(actor, r.revision.objective);
        await db.transaction(async (tx) => {
          const [published] = await tx
            .update(runs)
            .set({ state: 'ready', evidence, lease: null, leaseUntil: null, updatedAt: new Date() })
            .where(held)
            .returning({ id: runs.id });
          if (published)
            await app.services.audit.append(
              {
                action: 'strategy.run.completed',
                objectType: 'strategy_run',
                objectId: job.id,
                actorUserId: actor.userId,
                actorRole: actor.role,
                isDemo: actor.demo,
              },
              tx,
            );
        });
      } catch {
        await db
          .update(runs)
          .set({ state: 'failed', lease: null, leaseUntil: null, updatedAt: new Date() })
          .where(held);
      }
    }
  }
  function wake() {
    if (!closed && !inFlight)
      inFlight = drain()
        .catch(() => app.log.warn('Competition planning worker will retry'))
        .finally(() => {
          inFlight = undefined;
        });
  }
  let timer: ReturnType<typeof setInterval> | undefined;
  app.addHook('onReady', async () => {
    timer = setInterval(wake, 30000);
    timer.unref();
  });
  app.addHook('onClose', async () => {
    closed = true;
    clearInterval(timer);
    await inFlight;
  });
  api.post('/strategy/revisions/:id/runs', {
    config,
    schema: { params, body: z.object({ requestId: z.uuid() }).strict() },
    handler: async (req, reply) => {
      const [r] = await db
        .select({ id: rev.id })
        .from(rev)
        .where(and(eq(rev.id, req.params.id), owner(req.user!)));
      if (!r) throw new NotFoundError('Revision');
      await db
        .insert(runs)
        .values({ id: req.body.requestId, revisionId: r.id, state: 'queued' })
        .onConflictDoNothing();
      const [job] = await db
        .select({ id: runs.id })
        .from(runs)
        .where(and(eq(runs.id, req.body.requestId), eq(runs.revisionId, r.id)));
      if (!job) throw new ConflictError('Request identifier unavailable');
      req.auditContext = { objectId: job.id };
      wake();
      return reply.code(202).send(job);
    },
  });
  api.get('/strategy/revisions/:id/runs', {
    config,
    schema: { params },
    handler: (req) =>
      db
        .select({ id: runs.id, state: runs.state, createdAt: runs.createdAt })
        .from(runs)
        .innerJoin(rev, eq(rev.id, runs.revisionId))
        .where(and(eq(rev.id, req.params.id), owner(req.user!)))
        .orderBy(desc(runs.createdAt))
        .limit(10),
  });
  api.get('/strategy/runs/:id/report', {
    config,
    schema: { params },
    handler: async (req) => {
      const [row] = await db
        .select({ job: runs, objective: rev.objective })
        .from(runs)
        .innerJoin(rev, eq(rev.id, runs.revisionId))
        .where(and(eq(runs.id, req.params.id), owner(req.user!)));
      if (!row) throw new NotFoundError('Run');
      if (row.job.state !== 'ready' || !row.job.evidence)
        throw new ConflictError('Run has no completed report');
      const result = await evaluate(req.user!, row.objective, row.job.evidence);
      if (
        result.evidence.digest !== row.job.evidence.digest ||
        result.evidence.version !== row.job.evidence.version
      )
        throw new ConflictError('The saved run has stale evidence');
      req.auditContext = { objectId: row.job.id };
      return {
        report: result.report,
        explanation: await explain(result.report, 'evidence', { ...env, META_API_KEY: '' }),
      };
    },
  });
}
