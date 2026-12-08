import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { challengeBoard, cueId } from '@khel/core';
import { BreakthroughService } from './challenges';
import { NotFoundError } from '../../lib/errors';
export async function challengeRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>(),
    service = new BreakthroughService(app.services);
  const id = z.object({ id: z.uuid() }),
    params = id.extend({ experiment: z.uuid() });
  const meta = { tags: ['video'], security: [{ bearer: [] }] };
  const audit = { object: 'athlete', action: 'video.challenge', sensitive: true };
  const path = '/athletes/:id/push-up-challenges';
  for (const portal of [false, true]) {
    r.get((portal ? '/portal' : '') + path, {
      schema: { ...meta, params: id, response: { 200: challengeBoard } },
      config: {
        permission: portal ? 'portal.view' : 'video.view',
        audit: { ...audit, action: 'video.challenge.view' },
      },
      handler: async (req, reply) => {
        req.auditContext = { objectId: req.params.id };
        reply.header('cache-control', 'private, no-store');
        return service.board(req.user!, req.params.id, portal);
      },
    });
  }
  r.post(path, {
    schema: { ...meta, params: id, body: z.object({ baselineId: z.uuid() }), response: { 200: id } },
    config: { permission: 'video.capture', audit },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return service.propose(req.user!, req.params.id, req.body.baselineId);
    },
  });
  r.post(path + '/:experiment/decision', {
    schema: { ...meta, params, body: z.object({ cue: cueId.nullable() }), response: { 200: id } },
    config: { permission: 'video.capture', audit: { ...audit, action: 'video.challenge.decision' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return service.decide(req.user!, req.params.id, req.params.experiment, req.body.cue);
    },
  });
  r.post(path + '/:experiment/follow-up', {
    schema: {
      ...meta,
      params,
      body: z.object({ analysisId: z.uuid(), tried: z.boolean() }),
      response: { 200: id },
    },
    config: { permission: 'video.capture', audit: { ...audit, action: 'video.challenge.evaluate' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return service.evaluate(
        req.user!,
        req.params.id,
        req.params.experiment,
        req.body.analysisId,
        req.body.tried,
      );
    },
  });
  // Replay media is read through the existing scoped file service, with current consent checked again.
  r.get(path + '/:experiment/file/:videoId', {
    schema: { ...meta, params: params.extend({ videoId: z.uuid() }) },
    config: { permission: 'video.view', audit: { ...audit, action: 'video.challenge.replay' } },
    handler: async (req, reply) => {
      const { id, experiment, videoId } = req.params;
      req.auditContext = { objectId: id };
      const board = await service.board(req.user!, id);
      const e = board.challenges.find((x) => x.id === experiment);
      if (!e || (e.videoId !== videoId && !e.trials.some((t) => t.videoId === videoId)))
        throw new NotFoundError('Replay');
      const file = await app.services.videos.file(req.user!, videoId);
      return reply
        .header('cache-control', 'private, no-store')
        .type(file.mimeType)
        .send(Buffer.from(file.bytes));
    },
  });
}
