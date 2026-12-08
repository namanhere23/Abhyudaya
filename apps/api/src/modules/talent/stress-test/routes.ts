import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  approveRubricInput,
  createReviewInput,
  closeReviewInput,
  reviewSetupSchema,
  reviewRunSchema,
  reviewAnalysisSchema,
  reviewResponseInput,
  selectionScenarioInput,
} from '@khel/core';
import { SelectionReviews } from './service';
import { SelectionReviewActions } from './actions';
import { createSelectionReviewWriter } from '../../../adapters/llm/selection-review';

export async function selectionReviewRoutes(app: FastifyInstance) {
  const { db, selections, config, audit, env, adapters } = app.services;
  const service = new SelectionReviews(
    db,
    selections,
    config,
    audit,
    env.DEMO_MODE,
    adapters.selectionReviewWriter ?? createSelectionReviewWriter(env),
  );
  const actions = new SelectionReviewActions(service);
  const r = app.withTypeProvider<ZodTypeProvider>();
  const base = { tags: ['selection-review'], security: [{ bearer: [] }] };
  const params = z.object({ id: z.uuid() }),
    runParams = params.extend({ runId: z.uuid() });
  const saved = z.object({ id: z.uuid() });
  // Replays must pass current event, panel, consent and staleness checks in the service.
  const permissions = {
    permission: 'selection.manage|selection.panel',
    audit: false as const,
    idempotency: false as const,
  };
  r.addHook('onSend', async (_req, reply, payload) => {
    reply.header('cache-control', 'private, no-store');
    return payload;
  });
  r.get('/selections/:id/stress-test', {
    schema: { ...base, params, response: { 200: reviewSetupSchema } },
    config: permissions,
    handler: (req) => service.setup(req.user!, req.params.id),
  });
  r.post('/selections/:id/rubrics', {
    schema: { ...base, params, body: approveRubricInput, response: { 200: saved } },
    config: { ...permissions, permission: 'selection.manage' },
    handler: (req) => service.approve(req.user!, req.params.id, req.body),
  });
  r.post('/selections/:id/stress-tests', {
    schema: { ...base, params, body: createReviewInput, response: { 200: saved } },
    config: permissions,
    handler: (req) => service.start(req.user!, req.params.id, req.body),
  });
  r.get('/selections/:id/stress-tests/:runId', {
    schema: { ...base, params: runParams, response: { 200: reviewRunSchema } },
    config: permissions,
    handler: (req) => service.get(req.user!, req.params.id, req.params.runId),
  });
  r.post('/selections/:id/stress-tests/:runId/scenarios', {
    schema: {
      ...base,
      params: runParams,
      body: selectionScenarioInput,
      response: { 200: reviewAnalysisSchema },
    },
    config: permissions,
    handler: (req) => actions.scenario(req.user!, req.params.id, req.params.runId, req.body.weights),
  });
  r.post('/selections/:id/stress-tests/:runId/responses', {
    schema: { ...base, params: runParams, body: reviewResponseInput, response: { 200: saved } },
    config: permissions,
    handler: (req) => actions.respond(req.user!, req.params.id, req.params.runId, req.body),
  });
  r.post('/selections/:id/stress-tests/:runId/review', {
    schema: { ...base, params: runParams, body: closeReviewInput, response: { 200: saved } },
    config: { ...permissions, permission: 'selection.manage' },
    handler: (req) => actions.close(req.user!, req.params.id, req.params.runId, req.body.reason),
  });
  r.get('/selections/:id/stress-tests/:runId/export.json', {
    schema: { ...base, params: runParams },
    config: permissions,
    handler: async (req, reply) =>
      reply
        .type('application/json')
        .header('content-disposition', 'attachment; filename="selection-review.json"')
        .send(JSON.stringify(await actions.export(req.user!, req.params.id, req.params.runId), null, 2)),
  });
  // A database lease makes recovery safe across API instances. Tests call the explicit run path.
  if (env.NODE_ENV !== 'test') {
    const cfg = await service.settings();
    const timer = setInterval(() => {
      void service.recover().catch((error) => app.log.error(error, 'selection review recovery failed'));
    }, cfg.timeoutMs);
    timer.unref();
    app.addHook('onClose', async () => {
      clearInterval(timer);
    });
  }
}
