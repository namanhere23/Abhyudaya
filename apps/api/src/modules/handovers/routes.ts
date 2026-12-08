import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { handoverAnswer, handoverBoard, handoverNote } from '@khel/core/handovers';
import { HANDOVER, HandoverService } from './service';

export async function handoverRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const service = new HandoverService(app.services);
  const base = '/athletes/:id/handovers';
  const subject = z.object({ id: z.uuid() });
  const packet = subject.extend({ packetId: z.uuid() });
  const lang = z.enum(['en', 'hi']).default('en');
  const version = z.number().int().positive().max(2147483646);
  const saved = z.object({ id: z.uuid() });
  const meta = { tags: ['handovers'], security: [{ bearer: [] }] };
  const config = {
    permission: HANDOVER,
    idempotency: false as const,
    audit: { object: 'athlete', action: 'handover.view', sensitive: true },
  };
  r.addHook('onRequest', async (_req, reply) => {
    reply.header('cache-control', 'private, no-store');
  });
  r.get(base, {
    config,
    schema: { ...meta, params: subject, querystring: z.object({ lang }), response: { 200: handoverBoard } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return service.board(req.user!, req.params.id, req.query.lang);
    },
  });
  r.put(base + '/:packetId', {
    config: { ...config, audit: { ...config.audit, action: 'handover.save' } },
    schema: {
      ...meta,
      params: packet,
      body: z.object({ version: z.union([z.literal(0), version]), notes: handoverNote }).strict(),
      response: { 200: saved.extend({ version }) },
    },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return service.save(req.user!, req.params.id, req.params.packetId, req.body.version, req.body.notes);
    },
  });
  r.post(base + '/:packetId/publish', {
    config: { ...config, audit: { ...config.audit, action: 'handover.publish' } },
    schema: { ...meta, params: packet, body: z.object({ version }).strict(), response: { 200: saved } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return service.publish(req.user!, req.params.id, req.params.packetId, req.body.version);
    },
  });
  r.post(base + '/:packetId/read', {
    config: { ...config, audit: { ...config.audit, action: 'handover.read' } },
    schema: { ...meta, params: packet, body: z.object({}).strict(), response: { 200: saved } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return service.read(req.user!, req.params.id, req.params.packetId);
    },
  });
  r.post(base + '/:packetId/ask', {
    config: { ...config, audit: { ...config.audit, action: 'handover.question' } },
    schema: {
      ...meta,
      params: packet,
      body: z
        .object({
          question: z.string().trim().min(2).max(800),
          lang,
          useAi: z.boolean().default(false),
          history: z.boolean().default(false),
        })
        .strict(),
      response: { 200: handoverAnswer },
    },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return service.ask(
        req.user!,
        req.params.id,
        req.params.packetId,
        req.body.question,
        req.body.lang,
        req.body.useAi,
        req.body.history,
      );
    },
  });
}
