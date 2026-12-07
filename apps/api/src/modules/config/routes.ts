import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { FeatureFlags } from './flags';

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

  const flags = new FeatureFlags(app.services.db, config);

  r.get('/admin/flags', {
    schema: {
      tags,
      summary: 'Feature flags: the default for each feature and the institutions that differ',
      response: {
        200: z.array(
          z.object({
            key: z.string(),
            default: z.boolean(),
            description: z.string().nullable(),
            overrides: z.array(
              z.object({
                institutionId: z.uuid(),
                institutionName: z.string(),
                institutionNameHi: z.string().nullable(),
                value: z.boolean(),
                updatedAt: z.date(),
              }),
            ),
          }),
        ),
      },
      security,
    },
    config: { permission: 'config.manage' },
    handler: async () => flags.list(),
  });

  r.put('/admin/flags/:key/institutions/:institutionId', {
    schema: {
      tags,
      summary: 'Turn a feature on or off for one institution (null returns it to the default)',
      params: z.object({ key: z.string().max(80), institutionId: z.uuid() }),
      body: z.object({ value: z.boolean().nullable(), reason: z.string().trim().min(5).max(500) }),
      response: {
        200: z.object({
          key: z.string(),
          institutionId: z.uuid(),
          value: z.boolean().nullable(),
          effective: z.boolean(),
        }),
      },
      security,
    },
    config: { permission: 'config.manage', audit: { object: 'institution', action: 'feature_flag.changed' } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.institutionId;
      req.auditContext.details = { key: req.params.key, value: req.body.value, reason: req.body.reason };
      return flags.set(
        req.params.key,
        req.params.institutionId,
        req.body.value,
        req.body.reason,
        req.user!.userId,
      );
    },
  });
}
