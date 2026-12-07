import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { and, desc, eq, gte, like, lt, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { isoDateSchema } from '@khel/core';
import { resetDemo, schema as s, seedDemo } from '@khel/db';
import { NotFoundError } from '../../lib/errors';
import { fullExport } from './full-export';

const tags = ['admin'];
const security = [{ bearer: [] }];

export async function adminRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { audit, db, policy, config, env } = app.services;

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
        /** Matches the start of the action, so `consent.` finds every consent action. */
        action: z.string().max(80).optional(),
        /** IST calendar dates, inclusive. */
        from: isoDateSchema.optional(),
        to: isoDateSchema.optional(),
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
            actorName: z.string().nullable(),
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
      if (q.action) where.push(like(s.auditEvents.action, `${q.action.replace(/[%_\\]/g, '\\$&')}%`));
      if (q.from) where.push(gte(s.auditEvents.at, new Date(`${q.from}T00:00:00+05:30`)));
      if (q.to)
        where.push(lt(s.auditEvents.at, new Date(new Date(`${q.to}T00:00:00+05:30`).getTime() + 86_400_000)));
      if (q.beforeSeq) where.push(lt(s.auditEvents.seq, q.beforeSeq));
      return db
        .select({
          seq: s.auditEvents.seq,
          at: s.auditEvents.at,
          actorUserId: s.auditEvents.actorUserId,
          actorRole: s.auditEvents.actorRole,
          actorName: s.users.displayName,
          action: s.auditEvents.action,
          objectType: s.auditEvents.objectType,
          objectId: s.auditEvents.objectId,
          ip: s.auditEvents.ip,
          details: s.auditEvents.details,
        })
        .from(s.auditEvents)
        .leftJoin(s.users, eq(s.users.id, s.auditEvents.actorUserId))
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

  r.get('/admin/export/full', {
    schema: {
      tags,
      summary: 'Every table as CSV in one zip, with a JSON manifest of columns and types (FR-INT-06)',
      security,
    },
    config: {
      permission: 'config.manage',
      audit: { sensitive: true, object: 'export', action: 'export.full' },
    },
    handler: async (req, reply) => {
      await policy.require(req.user!, 'config.manage');
      if (req.user!.scopeLevel !== 'state') throw new NotFoundError('Export');
      const { bytes, manifest } = await fullExport(db, config, { by: req.user!.userId });
      req.auditContext.details = {
        tables: manifest.tables.length,
        rows: manifest.tables.reduce((n, t) => n + t.rows, 0),
      };
      const stamp = manifest.generatedAt.slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
      return reply
        .header('content-type', 'application/zip')
        .header('content-disposition', `attachment; filename="khel-pragati-export-${stamp}.zip"`)
        .header('cache-control', 'no-store')
        .send(bytes);
    },
  });

  r.post('/admin/demo/reset', {
    schema: {
      tags,
      summary: 'Demo only: wipe the synthetic data and generate it again (everyone signs in again)',
      response: { 200: z.object({ removed: z.record(z.string(), z.number()), created: z.unknown() }) },
      security,
    },
    config: { permission: 'config.manage', audit: { object: 'demo', action: 'demo.reset' } },
    handler: async () => {
      // Outside demo mode the button and the route do not exist (FR-ADM-08).
      if (!env.DEMO_MODE) throw new NotFoundError('Route');
      const removed = await resetDemo(db);
      const created = await seedDemo(db);
      return { removed, created };
    },
  });
}
