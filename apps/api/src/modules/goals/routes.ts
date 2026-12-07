import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { goalInput, goalList, goalPatch, goalPreview, goalView } from './schemas';
import type { GoalsService } from './service';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** Goals and the development roadmap (COA): goals per athlete with progress and milestones. */
export function goalsRoutes(svc: GoalsService) {
  return async (app: FastifyInstance) => {
    const r = app.withTypeProvider<ZodTypeProvider>();
    const tags = ['goals'];

    r.get('/athletes/:id/goals', {
      schema: {
        tags,
        summary: "The athlete's goals with progress and milestones, and the roadmap timeline",
        params: idParams,
        response: { 200: goalList },
        security,
      },
      config: { permission: 'goals.view' },
      handler: async (req) => svc.list(req.user!, req.params.id),
    });

    r.post('/athletes/:id/goals/preview', {
      schema: {
        tags,
        summary: 'Baseline and milestones suggested from the benchmark ladder, before saving a goal',
        params: idParams,
        body: goalInput,
        response: { 200: goalPreview },
        security,
      },
      config: { permission: 'goals.manage', audit: false },
      handler: async (req) => svc.preview(req.user!, req.params.id, req.body),
    });

    r.post('/athletes/:id/goals', {
      schema: {
        tags,
        summary: 'Set a goal (a coach) or propose one (the athlete)',
        params: idParams,
        body: goalInput,
        response: { 201: goalView },
        security,
      },
      config: { permission: 'goals.manage', audit: { object: 'goal' } },
      handler: async (req, reply) => {
        const g = await svc.create(req.user!, req.params.id, req.body);
        req.auditContext.objectId = g.id;
        return reply.code(201).send(g);
      },
    });

    r.patch('/goals/:id', {
      schema: {
        tags,
        summary: 'Accept, close or change a goal (optimistic concurrency on version)',
        params: idParams,
        body: goalPatch,
        response: { 200: goalView },
        security,
      },
      config: { permission: 'goals.manage', audit: { object: 'goal' } },
      handler: async (req) => {
        req.auditContext.objectId = req.params.id;
        return svc.update(req.user!, req.params.id, req.body);
      },
    });
  };
}
