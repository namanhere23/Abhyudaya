import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { istToday, wearableSettings, sleepSettings, sleepComparisons } from '@khel/core';
import { schema as s } from '@khel/db';
import { ForbiddenError, NotFoundError } from '../../lib/errors';
import { subjectFilter } from './access';
import { googleWebhookRoutes } from './google-webhook';
import { googleRoutes } from './google-routes';
import { cohortCoverage } from './cohort';
import { trackerPdf } from './report';
import { nativeRoutes } from './native';
import { simulatedBatch } from './simulator';
import { wearableTraining } from '../training/wearable-context';
import { wearableAssessments } from '../assessment/wearable-context';
import { addDays, isoDate } from '@khel/core';
import { currentPoints, ingest, timeline } from './storage';

import { params, access } from './route-options';
import { connectionRoutes } from './connections';
const a = s.athletes,
  c = s.wearableConnections;
export async function wearableRoutes(app: FastifyInstance) {
  const api = app.withTypeProvider<ZodTypeProvider>(),
    { db, env, config } = app.services;
  const settings = async () => wearableSettings.parse(await config.get('wearables.analysis'));
  api.addHook('onRequest', async (_req, reply) => {
    reply.header('cache-control', 'private, no-store');
  });
  await api.register(googleRoutes);
  await api.register(googleWebhookRoutes);
  await api.register(nativeRoutes);
  await api.register(connectionRoutes);
  api.get('/wearables/:id/pdf', {
    config: access('wearables.self'),
    schema: { params, querystring: z.object({ date: z.iso.date(), lang: z.enum(['en', 'hi']) }) },
    handler: async (req, reply) => {
      const u = req.user!,
        filter = await subjectFilter(app.services, u, 'wearables.self');
      if (u.role !== 'athlete') throw new ForbiddenError();
      const [row] = await db
        .select({ connection: c })
        .from(c)
        .innerJoin(a, eq(a.id, c.athleteId))
        .where(and(eq(a.id, req.params.id), filter));
      if (!row) throw new NotFoundError();
      return reply
        .type('application/pdf')
        .header('Content-Disposition', 'attachment; filename="tracker-report.pdf"')
        .send(
          await trackerPdf(
            await timeline(db, row.connection, req.query.date, await settings()),
            u,
            req.query.lang,
          ),
        );
    },
  });
  api.get('/wearables/members', {
    schema: { querystring: z.object({ athleteId: z.uuid().optional() }) },
    config: access('wearables.view'),
    handler: async (req) => {
      const filter = await subjectFilter(app.services, req.user!, 'wearables.view');
      return db
        .select({
          id: a.id,
          name: a.nameEn,
          connected: sql<boolean>`${c.id} is not null`,
          latestDate: sql<
            string | null
          >`(select max(local_date) from wearable_readings where connection_id=${c.id})`,
        })
        .from(a)
        .leftJoin(c, eq(c.athleteId, a.id))
        .where(
          and(
            filter,
            req.query.athleteId ? eq(a.id, req.query.athleteId) : undefined,
            req.user!.role === 'coach' ? eq(c.coach, true) : undefined,
          ),
        )
        .orderBy(a.nameEn, a.id);
    },
  });
  api.get('/wearables/:id/timeline', {
    config: access('wearables.view'),
    schema: {
      params,
      querystring: z.object({ date: z.iso.date().optional(), knownAt: z.iso.datetime().optional() }),
    },
    handler: async (req) => {
      const filter = await subjectFilter(app.services, req.user!, 'wearables.view');
      const [row] = await db
        .select({ connection: c })
        .from(c)
        .innerJoin(a, eq(a.id, c.athleteId))
        .where(
          and(eq(a.id, req.params.id), filter, req.user!.role === 'coach' ? eq(c.coach, true) : undefined),
        );
      if (!row) throw new NotFoundError();
      return timeline(
        db,
        row.connection,
        req.query.date ?? istToday(),
        await settings(),
        req.query.knownAt ? new Date(req.query.knownAt) : undefined,
      );
    },
  });
  api.get('/wearables/:id/sleep', {
    config: access('wearables.view'),
    schema: { params, querystring: z.object({ date: z.iso.date() }) },
    handler: async (req) => {
      const u = req.user!,
        id = req.params.id,
        date = req.query.date,
        filter = await subjectFilter(app.services, u, 'wearables.view');
      const [row] = await db
        .select({ id: c.id, metrics: c.metrics })
        .from(c)
        .innerJoin(a, eq(a.id, c.athleteId))
        .where(and(eq(a.id, id), filter, u.role === 'coach' ? eq(c.coach, true) : undefined));
      if (!row) throw new NotFoundError();
      if (
        !row.metrics.includes('sleepMinutes') ||
        (u.role !== 'athlete' && !(await app.services.policy.ruleFor(u.role, 'results.view')))
      )
        return [];
      const gate = sleepSettings.parse(await config.get('wearables.sleep_comparison'));
      const from = isoDate(addDays(new Date(date), -gate.days));
      const readings = await currentPoints(
        db,
        row.id,
        isoDate(addDays(new Date(from), -1)),
        date,
        'sleepMinutes',
      );
      return sleepComparisons(readings, await wearableAssessments(db, id, from, date), gate);
    },
  });
  api.get('/wearables/:id/context', {
    config: access('wearables.view'),
    schema: { params, querystring: z.object({ date: z.iso.date() }) },
    handler: async (req) => {
      const u = req.user!,
        id = req.params.id,
        through = req.query.date;
      const filter = await subjectFilter(app.services, u, 'wearables.view');
      const [row] = await db
        .select({ reviewPending: c.reviewPending })
        .from(c)
        .innerJoin(a, eq(a.id, c.athleteId))
        .where(and(eq(a.id, id), filter, u.role === 'coach' ? eq(c.coach, true) : undefined));
      if (!row) throw new NotFoundError();
      const from = isoDate(addDays(new Date(through), -(await settings()).days));
      const caps = await app.services.policy.capabilitiesFor(u.role);
      return {
        ...row,
        sessions:
          caps['training.view'] || u.role === 'athlete' ? await wearableTraining(db, id, from, through) : [],
        assessments:
          caps['results.view'] || u.role === 'athlete'
            ? await wearableAssessments(db, id, from, through)
            : [],
      };
    },
  });
  api.post('/wearables/:id/review', {
    config: access('wearables.view'),
    schema: { params, body: z.object({ pending: z.boolean() }) },
    handler: async (req) => {
      const u = req.user!,
        filter = await subjectFilter(app.services, u, 'wearables.view');
      if (u.role !== 'coach') throw new ForbiddenError();
      const scoped = db
        .select({ id: a.id })
        .from(a)
        .where(and(filter, eq(a.id, req.params.id)));
      const changed = await db
        .update(c)
        .set({ reviewPending: req.body.pending })
        .where(and(eq(c.coach, true), sql`${c.athleteId} in (${scoped})`))
        .returning({ id: c.id });
      if (!changed.length) throw new NotFoundError();
      return { pending: req.body.pending };
    },
  });
  api.get('/wearables/cohort', {
    config: access('wearables.cohort'),
    handler: async (req) => {
      const filter = await subjectFilter(app.services, req.user!, 'wearables.cohort');
      return cohortCoverage(db, filter, await settings());
    },
  });
  api.post('/wearables/demo', {
    config: access('wearables.view'),
    schema: { body: z.object({ stage: z.enum(['baseline', 'correction']) }) },
    handler: async (req) => {
      if (!env.DEMO_MODE || !['coach', 'athlete'].includes(req.user!.role)) throw new ForbiddenError();
      const filter = await subjectFilter(app.services, req.user!, 'wearables.view');
      return db.transaction(async (tx) => {
        const [person] = await tx
          .select({ id: a.id })
          .from(a)
          .innerJoin(c, eq(c.athleteId, a.id))
          .where(
            and(
              filter,
              eq(c.source, 'simulated'),
              req.user!.role === 'coach' ? eq(c.coach, true) : undefined,
            ),
          )
          .orderBy(a.nameEn, a.id)
          .limit(1)
          .for('update');
        if (!person) throw new NotFoundError('Demo athlete');
        const [row] = await tx.select().from(c).where(eq(c.athleteId, person.id)).for('update');
        if (!row || row.source !== 'simulated' || (req.user!.role === 'coach' && !row.coach))
          throw new ForbiddenError();
        if (row.notice === 'demo-profile-v1') {
          const [last] = await tx
            .select({ date: sql<string | null>`max(local_date)` })
            .from(s.wearableReadings)
            .where(eq(s.wearableReadings.connectionId, row.id));
          const date = last?.date ?? istToday();
          const [sleep] = await currentPoints(tx, row.id, date, date, 'sleepMinutes');
          const changes =
            req.body.stage === 'correction' && sleep?.revision === 1 && sleep.value != null
              ? [
                  {
                    date,
                    metric: 'sleepMinutes' as const,
                    value: Math.min(1440, sleep.value + 12),
                    revision: 2,
                  },
                ]
              : [];
          return { athleteId: person.id, date, ...(await ingest(tx, row, changes, istToday())) };
        }
        const date = istToday(row.createdAt);
        const readings = (await simulatedBatch(date, req.body.stage)).filter((p) =>
          row.metrics.includes(p.metric),
        );
        return { athleteId: person.id, date, ...(await ingest(tx, row, readings, istToday())) };
      });
    },
  });
}
