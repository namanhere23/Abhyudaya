import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AUTHENTICATED } from '../../policy/types';
import { savedView, savedViewInput, savedViewList, summaryQuery, summaryView } from './schemas';

const security = [{ bearer: [] }];

/** Role dashboards (DSH): one summary endpoint for every level, and saved views. */
export async function dashboardRoutes(app: FastifyInstance) {
  const { dashboards, savedViews } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['dashboards'];

  r.get('/dashboards/summary', {
    schema: {
      tags,
      summary:
        'Dashboard for a state, division, district, institution or squad: KPI tiles with definitions and the previous period, children, trends, pipeline, map (FR-DSH-01…03, 08)',
      querystring: summaryQuery,
      response: { 200: summaryView },
      security,
    },
    config: { permission: 'dashboards.view' },
    handler: async (req) => dashboards.summary(req.user!, req.query),
  });

  r.get('/saved-views', {
    schema: { tags, summary: 'Your saved views', response: { 200: savedViewList }, security },
    config: { permission: AUTHENTICATED },
    handler: async (req) => savedViews.list(req.user!),
  });

  r.post('/saved-views', {
    schema: {
      tags,
      summary: 'Save the current view with its filters (FR-DSH-07)',
      body: savedViewInput,
      response: { 201: savedView },
      security,
    },
    config: { permission: AUTHENTICATED, audit: { object: 'saved_view', action: 'saved_view.create' } },
    handler: async (req, reply) => {
      const row = await savedViews.create(req.user!, req.body);
      req.auditContext = { objectId: row.id };
      return reply.code(201).send(row);
    },
  });

  r.delete('/saved-views/:id', {
    schema: {
      tags,
      summary: 'Delete one of your saved views',
      params: z.object({ id: z.uuid() }),
      response: { 200: z.object({ id: z.uuid(), deleted: z.boolean() }) },
      security,
    },
    config: { permission: AUTHENTICATED, audit: { object: 'saved_view', action: 'saved_view.delete' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return savedViews.remove(req.user!, req.params.id);
    },
  });
}
