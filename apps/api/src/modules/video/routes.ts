import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { liveRepInput } from '@khel/core';
import { coachingView } from './coaching';
import { challengeRoutes } from './challenge-routes';
import {
  VIDEO_BODY_LIMIT,
  analysisInput,
  analysisView,
  annotationInput,
  annotationView,
  confirmInput,
  setupView,
  videoDetail,
  videoInput,
  videoView,
} from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** Video measurement (VID): capture records, pose-signal analysis, review and confirmation into results. */
export async function videoRoutes(app: FastifyInstance) {
  await challengeRoutes(app);
  const { videos } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['video'];

  r.get('/video/setup', {
    schema: {
      tags,
      summary: 'Tests measurable from video, frame-rate floors, retention and the pose model to load',
      response: { 200: setupView },
      security,
    },
    config: { permission: 'video.capture|video.view' },
    handler: async () => videos.setup(),
  });

  r.get('/athletes/:id/videos', {
    schema: {
      tags,
      summary: "An athlete's videos",
      params: idParams,
      response: { 200: z.array(videoView) },
      security,
    },
    config: { permission: 'video.view' },
    handler: async (req) => videos.list(req.user!, req.params.id),
  });

  r.post('/athletes/:id/live-rep-sets', {
    schema: {
      tags,
      summary: 'Publish a live rep assessment from timestamped joint angles',
      params: idParams,
      body: liveRepInput,
      response: { 200: z.object({ resultId: z.uuid(), value: z.number() }) },
      security,
    },
    config: { permission: 'video.capture', audit: { action: 'video.confirm', object: 'video' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.body.sessionId };
      return videos.publishLive(req.user!, req.params.id, req.body);
    },
  });

  r.post('/athletes/:id/videos', {
    schema: {
      tags,
      summary:
        'Record a video capture: needs video consent and the frame rate the analysis needs; the file itself is optional (FR-VID-01, 04)',
      params: idParams,
      body: videoInput,
      response: { 201: videoView },
      security,
    },
    bodyLimit: VIDEO_BODY_LIMIT,
    config: { permission: 'video.capture', audit: { object: 'video', action: 'video.capture' } },
    handler: async (req, reply) => {
      const row = await videos.create(req.user!, req.params.id, req.body);
      req.auditContext = { objectId: row.id };
      return reply.code(201).send(row);
    },
  });

  r.get('/videos/:id', {
    schema: {
      tags,
      summary: 'A video with its analyses and annotations; every view is audited',
      params: idParams,
      response: { 200: videoDetail },
      security,
    },
    config: { permission: 'video.view', audit: { object: 'video', action: 'video.view', sensitive: true } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return videos.get(req.user!, req.params.id);
    },
  });

  r.get('/videos/:id/file', {
    schema: { tags, summary: 'Play the stored video; every view is audited', params: idParams, security },
    config: { permission: 'video.view', audit: { object: 'video', action: 'video.play', sensitive: true } },
    handler: async (req, reply) => {
      req.auditContext = { objectId: req.params.id };
      const f = await videos.file(req.user!, req.params.id);
      return reply
        .header('content-type', f.mimeType)
        .header('cache-control', 'no-store')
        .send(Buffer.from(f.bytes));
    },
  });

  r.delete('/videos/:id', {
    schema: {
      tags,
      summary: 'Delete a video; its measurements and confirmed results stay',
      params: idParams,
      response: { 200: z.object({ id: z.uuid(), deleted: z.boolean() }) },
      security,
    },
    config: { permission: 'video.capture', audit: { object: 'video', action: 'video.delete' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return videos.remove(req.user!, req.params.id);
    },
  });

  r.post('/videos/:id/analyses', {
    schema: {
      tags,
      summary:
        'Measure from the pose signal: jump height from flight time, rep count or sprint time; recomputed on the server (FR-VID-02…04)',
      params: idParams,
      body: analysisInput,
      response: { 201: analysisView },
      security,
    },
    bodyLimit: 2 * 1024 * 1024,
    config: { permission: 'video.capture', audit: { object: 'video', action: 'video.analyse' } },
    handler: async (req, reply) => {
      req.auditContext = { objectId: req.params.id };
      return reply.code(201).send(await videos.analyse(req.user!, req.params.id, req.body));
    },
  });

  r.post('/videos/:id/analyses/:analysisId/coaching', {
    schema: {
      tags,
      summary: 'Generate or retrieve coaching for a measured push-up set',
      params: z.object({ id: z.uuid(), analysisId: z.uuid() }),
      body: z.object({ lang: z.enum(['en', 'hi']) }),
      response: { 200: coachingView },
      security,
    },
    config: {
      permission: 'video.view',
      audit: { object: 'video', action: 'video.coaching', sensitive: true },
    },
    handler: async (req, reply) => {
      req.auditContext = { objectId: req.params.id };
      reply.header('cache-control', 'no-store');
      return videos.coaching(req.user!, req.params.id, req.params.analysisId, req.body.lang);
    },
  });

  r.post('/videos/:id/analyses/:analysisId/confirm', {
    schema: {
      tags,
      summary: 'Confirm a measurement: it becomes a result with method video (FR-VID-05)',
      params: z.object({ id: z.uuid(), analysisId: z.uuid() }),
      body: confirmInput,
      response: {
        201: z.object({ analysis: analysisView, resultId: z.uuid(), value: z.number().nullable() }),
      },
      security,
    },
    config: { permission: 'video.capture', audit: { object: 'video', action: 'video.confirm' } },
    handler: async (req, reply) => {
      req.auditContext = { objectId: req.params.id };
      return reply
        .code(201)
        .send(await videos.confirm(req.user!, req.params.id, req.params.analysisId, req.body));
    },
  });

  r.post('/videos/:id/annotations', {
    schema: {
      tags,
      summary: 'Mark a line, an angle or a note on a frame',
      params: idParams,
      body: annotationInput,
      response: { 201: annotationView },
      security,
    },
    config: { permission: 'video.view', audit: { object: 'video', action: 'video.annotate' } },
    handler: async (req, reply) => {
      req.auditContext = { objectId: req.params.id };
      return reply.code(201).send(await videos.annotate(req.user!, req.params.id, req.body));
    },
  });
}
