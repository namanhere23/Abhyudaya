import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, desc, eq, lt, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { schema as s } from '@khel/db';

const tags = ['admin'];
const security = [{ bearer: [] }];

export async function adminRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { audit, db, policy } = app.services;

  r.get('/admin/audit/verify', {
    schema: {
      tags,
      summary: 'Verify the hash chain of the audit log',
      response: {
        200: z.object({
          ok: z.boolean(),
          checked: z.number().int(),
          brokenAtSeq: z.number().int().nullable(),
          reason: z.string().nullable(),
        }),
      },
      security,
    },
    config: {
      permission: 'audit.view',
      audit: { sensitive: true, object: 'audit', action: 'audit.verified' },
    },
    handler: async () => audit.verify(),
  });

  r.get('/admin/audit', {
    schema: {
      tags,
      summary: 'Search audit events (newest first)',
      querystring: z.object({
        objectType: z.string().max(60).optional(),
        objectId: z.string().max(100).optional(),
        actorUserId: z.uuid().optional(),
        beforeSeq: z.coerce.number().int().optional(),
        limit: z.coerce.number().int().min(1).max(500).default(100),
      }),
      response: {
        200: z.array(
          z.object({
            seq: z.number().int(),
            at: z.date(),
            actorUserId: z.uuid().nullable(),
            actorRole: z.string().nullable(),
            action: z.string(),
            objectType: z.string(),
            objectId: z.string().nullable(),
            ip: z.string().nullable(),
            details: z.unknown(),
          }),
        ),
      },
      security,
    },
    config: {
      permission: 'audit.view',
      audit: { sensitive: true, object: 'audit', action: 'audit.searched' },
    },
    handler: async (req) => {
      const q = req.query;
      const where: SQL[] = [];
      if (q.objectType) where.push(eq(s.auditEvents.objectType, q.objectType));
      if (q.objectId) where.push(eq(s.auditEvents.objectId, q.objectId));
      if (q.actorUserId) where.push(eq(s.auditEvents.actorUserId, q.actorUserId));
      if (q.beforeSeq) where.push(lt(s.auditEvents.seq, q.beforeSeq));
      return db
        .select({
          seq: s.auditEvents.seq,
          at: s.auditEvents.at,
          actorUserId: s.auditEvents.actorUserId,
          actorRole: s.auditEvents.actorRole,
          action: s.auditEvents.action,
          objectType: s.auditEvents.objectType,
          objectId: s.auditEvents.objectId,
          ip: s.auditEvents.ip,
          details: s.auditEvents.details,
        })
        .from(s.auditEvents)
        .where(where.length ? and(...where) : undefined)
        .orderBy(desc(s.auditEvents.seq))
        .limit(q.limit);
    },
  });

  r.post('/admin/break-glass', {
    schema: {
      tags,
      summary: 'Emergency access to one athlete outside your scope (time-boxed, reviewed)',
      body: z.object({ athleteId: z.uuid(), reason: z.string().trim().min(10).max(1000) }),
      response: { 201: z.object({ id: z.uuid(), expiresAt: z.date() }) },
      security,
    },
    config: { permission: 'break_glass.use', audit: { object: 'athlete', action: 'break_glass.granted' } },
    handler: async (req, reply) => {
      const grant = await policy.grantBreakGlass(req.user!, req.body.athleteId, req.body.reason);
      req.auditContext.objectId = req.body.athleteId;
      req.auditContext.details = {
        grantId: grant.id,
        reason: grant.reason,
        expiresAt: grant.expiresAt.toISOString(),
      };
      return reply.code(201).send({ id: grant.id, expiresAt: grant.expiresAt });
    },
  });
}
