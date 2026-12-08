import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, desc, eq } from 'drizzle-orm';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import { REFERENCE_DIR, schema as s } from '@khel/db';
import { drillDraft, drillRule } from '@khel/core/video/drill-rule';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import { FeatureFlags } from '../config/flags';
import { compileDrill } from './compiler';

export async function drillRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { db, env, config, policy, consent } = app.services;
  const access = { permission: 'video.capture' };
  const meta = { tags: ['video'], security: [{ bearer: [] }] };
  const saved = z.object({ title: z.string().trim().min(1).max(120), rule: drillRule });
  const library = saved.extend({ id: z.uuid(), createdAt: z.date() });
  r.get('/drills', {
    config: access,
    schema: {
      ...meta,
      response: {
        200: z.object({
          starter: drillRule,
          library: z.array(library),
          demo: z.boolean(),
          aiAvailable: z.boolean(),
        }),
      },
    },
    handler: async (req) => {
      const { userId, positionId } = req.user!;
      const library = await db
        .select({
          id: s.cameraDrills.id,
          title: s.cameraDrills.title,
          rule: s.cameraDrills.rule,
          createdAt: s.cameraDrills.createdAt,
        })
        .from(s.cameraDrills)
        .where(and(eq(s.cameraDrills.ownerId, userId), eq(s.cameraDrills.positionId, positionId)))
        .orderBy(desc(s.cameraDrills.createdAt));
      return {
        library,
        starter: drillRule.parse(await config.get('video.drill_starter')),
        demo: env.DEMO_MODE,
        aiAvailable: Boolean(env.META_API_KEY || env.ANTHROPIC_API_KEY),
      };
    },
  });
  r.post('/drills/draft', {
    config: { ...access, audit: { object: 'camera_drill', action: 'drill.draft' } },
    schema: {
      ...meta,
      body: z.object({
        text: z.string().trim().min(1).max(3000),
        lang: z.enum(['en', 'hi']),
        current: saved.optional(),
      }),
      response: { 200: drillDraft },
    },
    handler: async (req) => compileDrill(env, req.body.text, req.body.lang, req.body.current),
  });
  r.post('/drills', {
    config: { ...access, audit: { object: 'camera_drill', action: 'drill.save' } },
    schema: { ...meta, body: saved, response: { 201: z.object({ id: z.uuid() }) } },
    handler: async (req, reply) => {
      const [row] = await db
        .insert(s.cameraDrills)
        .values({ ...req.body, ownerId: req.user!.userId, positionId: req.user!.positionId })
        .returning({ id: s.cameraDrills.id });
      req.auditContext = { objectId: row!.id };
      return reply.code(201).send(row!);
    },
  });
  r.get('/drills/sample', {
    config: access,
    schema: {
      ...meta,
      response: { 200: z.object({ fps: z.number(), keyframes: z.array(z.tuple([z.number(), z.number()])) }) },
    },
    handler: async () => {
      if (!env.DEMO_MODE) throw new NotFoundError('Sample');
      return JSON.parse(await readFile(resolve(REFERENCE_DIR, '../demo/drill-motion.json'), 'utf8')) as {
        fps: number;
        keyframes: [number, number][];
      };
    },
  });
  r.get('/athletes/:id/drill-access', {
    config: { ...access, audit: { object: 'athlete', action: 'drill.capture', sensitive: true } },
    schema: {
      ...meta,
      params: z.object({ id: z.uuid() }),
      response: { 200: z.object({ allowed: z.literal(true) }) },
    },
    handler: async (req, reply) => {
      const { id } = req.params;
      await policy.assertAthlete(req.user!, 'video.capture', id);
      await consent.gate(id, 'video');
      const [place] = await db
        .select({ id: s.athletes.primaryInstitutionId })
        .from(s.athletes)
        .where(eq(s.athletes.id, id));
      if (!(await new FeatureFlags(db, config).enabled('video_measurement', place?.id ?? null)))
        throw new RuleViolationError('feature_off', 'Video measurement is off at this institution');
      reply.header('Cache-Control', 'private, no-store');
      req.auditContext = { objectId: id };
      return { allowed: true as const };
    },
  });
}
