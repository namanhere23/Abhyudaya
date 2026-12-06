import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { isoDateSchema } from '@khel/core';
import { athleteAnalytics, explanation, metricDetail, metricSummary, runSummary, runView } from './schemas';
import { AnalyticsService } from './service';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** Analytics (ANL): status, the four performance metrics, gaps, maturity and calculation provenance. */
export async function analyticsRoutes(app: FastifyInstance) {
  const { db, policy, config, analyticsRunner } = app.services;
  const svc = new AnalyticsService(db, policy, config);
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['analytics'];

  r.get('/athletes/:id/analytics', {
    schema: {
      tags,
      summary: 'Progress status, the four metrics, test percentiles with gaps, focus areas and maturity',
      params: idParams,
      response: { 200: athleteAnalytics },
      security,
    },
    config: { permission: 'analytics.view' },
    handler: async (req) => svc.overview(req.user!, req.params.id),
  });

  r.get('/athletes/:id/metrics', {
    schema: {
      tags,
      summary: 'The four performance metrics: latest score, band, trend and next level',
      params: idParams,
      response: { 200: z.array(metricSummary) },
      security,
    },
    config: { permission: 'analytics.view' },
    handler: async (req) => svc.metrics(req.user!, req.params.id),
  });

  r.get('/athletes/:id/metrics/:code', {
    schema: {
      tags,
      summary: 'One metric: history per cycle, contributing results, levels and how it is calculated',
      params: z.object({ id: z.uuid(), code: z.string().regex(/^[a-z0-9_]{2,40}$/) }),
      response: { 200: metricDetail },
      security,
    },
    config: { permission: 'analytics.view' },
    handler: async (req) => svc.metric(req.user!, req.params.id, req.params.code),
  });

  r.get('/explain/:id', {
    schema: {
      tags,
      summary: 'How a percentile, status or metric score was calculated: inputs, method and versions',
      params: idParams,
      response: { 200: explanation },
      security,
    },
    config: { permission: 'analytics.view' },
    handler: async (req) => svc.explain(req.user!, req.params.id),
  });

  r.post('/admin/analytics/run', {
    schema: {
      tags,
      summary: 'Recompute analytics for every athlete, optionally refitting the norms',
      body: z
        .object({
          refitNorms: z.boolean().default(false),
          asOf: isoDateSchema.optional(),
          /** Wait for the run to finish (small datasets, tests); otherwise 202 with the run id. */
          wait: z.boolean().default(false),
        })
        .default({ refitNorms: false, wait: false }),
      response: { 200: runSummary, 202: z.object({ runId: z.string() }) },
      security,
    },
    config: { permission: 'analytics.run' },
    handler: async (req, reply) => {
      const { runId, done } = await analyticsRunner.startAll({
        refitNorms: req.body.refitNorms,
        asOf: req.body.asOf,
      });
      req.auditContext = { objectId: runId, details: { refitNorms: req.body.refitNorms } };
      if (req.body.wait) return done;
      done.catch((err: unknown) => req.log.error({ err, runId }, 'analytics run failed'));
      return reply.code(202).send({ runId });
    },
  });

  r.get('/admin/analytics/runs', {
    schema: { tags, summary: 'Recent analytics runs', response: { 200: z.array(runView) }, security },
    config: { permission: 'analytics.run' },
    handler: async () =>
      (await svc.runs()).map((x) => ({
        ...x,
        startedAt: x.startedAt.toISOString(),
        finishedAt: x.finishedAt?.toISOString() ?? null,
      })),
  });
}
