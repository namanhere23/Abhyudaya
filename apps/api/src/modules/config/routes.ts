import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

const tags = ['config'];
const security = [{ bearer: [] }];
const entrySchema = z.object({
  key: z.string(),
  value: z.unknown(),
  category: z.string(),
  description: z.string().nullable(),
  version: z.number().int(),
  updatedAt: z.date(),
});

export async function configRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { config } = app.services;

  r.get('/admin/config', {
    schema: {
      tags,
      summary: 'All thresholds and business rules',
      querystring: z.object({ category: z.string().max(60).optional() }),
      response: { 200: z.array(entrySchema) },
      security,
    },
    config: { permission: 'config.manage' },
    handler: async (req) => config.list(req.query.category),
  });

  r.get('/admin/config/:key/history', {
    schema: {
      tags,
      summary: 'Change log for one setting',
      params: z.object({ key: z.string().max(120) }),
      response: {
        200: z.array(
          z.object({
            id: z.uuid(),
            key: z.string(),
            oldValue: z.unknown(),
            newValue: z.unknown(),
            reason: z.string(),
            changedBy: z.uuid().nullable(),
            createdAt: z.date(),
          }),
        ),
      },
      security,
    },
    config: { permission: 'config.manage' },
    handler: async (req) => (await config.history(req.params.key)).map(({ updatedAt: _u, ...rest }) => rest),
  });

  r.put('/admin/config/:key', {
    schema: {
      tags,
      summary: 'Change a setting (reason required; versioned)',
      params: z.object({ key: z.string().max(120) }),
      body: z.object({
        value: z.unknown(),
        reason: z.string().trim().min(5).max(500),
        expectedVersion: z.number().int().optional(),
      }),
      response: { 200: entrySchema },
      security,
    },
    config: { permission: 'config.manage', audit: { object: 'config', action: 'config.changed' } },
    handler: async (req) => {
      const updated = await config.set(
        req.params.key,
        req.body.value,
        req.body.reason,
        req.user!.userId,
        req.body.expectedVersion,
      );
      req.auditContext.objectId = req.params.key;
      req.auditContext.details = { version: updated.version, reason: req.body.reason };
      return updated;
    },
  });
}
