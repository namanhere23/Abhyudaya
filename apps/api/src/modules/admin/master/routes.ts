import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { MASTER_ENTITIES } from './entities';
import { MasterDataService } from './service';

const tags = ['admin: master data'];
const security = [{ bearer: [] }];
const entityParams = z.object({ entity: z.enum(MASTER_ENTITIES) });
const values = z.record(z.string(), z.unknown());
const reason = z.string().trim().min(5).max(500);
const row = z.record(z.string(), z.unknown());

const fieldSpec = z.object({
  name: z.string(),
  type: z.enum(['text', 'int', 'number', 'bool', 'date', 'json', 'enum', 'ref', 'uuid']),
  required: z.boolean(),
  nullable: z.boolean(),
  editable: z.boolean(),
  immutable: z.boolean(),
  options: z.array(z.string()).readonly().optional(),
  ref: z.enum(MASTER_ENTITIES).optional(),
});

/** Master-data editors (FR-ADM-02): every write names a reason and lands in the audit log with the change. */
export async function masterDataRoutes(app: FastifyInstance) {
  const master = new MasterDataService(app.services.db, app.services.policy);
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.get('/admin/master', {
    schema: {
      tags,
      summary: 'The master data the console edits, with row counts',
      response: {
        200: z.array(
          z.object({
            key: z.enum(MASTER_ENTITIES),
            rows: z.number(),
            readOnly: z.boolean(),
            effectiveDated: z.boolean(),
          }),
        ),
      },
      security,
    },
    config: { permission: 'config.manage' },
    handler: async (req) => master.catalogue(req.user!),
  });

  r.get('/admin/master/:entity', {
    schema: {
      tags,
      summary: 'Rows of one master-data table with its field definitions and pick lists',
      params: entityParams,
      response: {
        200: z.object({
          key: z.enum(MASTER_ENTITIES),
          fields: z.array(fieldSpec),
          readOnly: z.boolean(),
          effectiveDated: z.boolean(),
          rows: z.array(row),
          refs: z.record(z.string(), z.array(z.object({ id: z.string(), label: z.string() }))),
        }),
      },
      security,
    },
    config: { permission: 'config.manage' },
    handler: async (req) => master.list(req.user!, req.params.entity),
  });

  r.post('/admin/master/:entity', {
    schema: {
      tags,
      summary: 'Add a master-data row',
      params: entityParams,
      body: z.object({ values, reason }),
      response: { 201: row },
      security,
    },
    config: { permission: 'config.manage', audit: { object: 'master_data', action: 'master.created' } },
    handler: async (req, reply) => {
      const created = await master.create(req.user!, req.params.entity, req.body.values);
      req.auditContext.objectId = created.id;
      req.auditContext.details = { entity: req.params.entity, after: created, reason: req.body.reason };
      return reply.code(201).send(created);
    },
  });

  r.patch('/admin/master/:entity/:id', {
    schema: {
      tags,
      summary: 'Change a master-data row (effective-dated rows are superseded, not overwritten)',
      params: entityParams.extend({ id: z.uuid() }),
      body: z.object({ values, reason }),
      response: { 200: row },
      security,
    },
    config: { permission: 'config.manage', audit: { object: 'master_data', action: 'master.updated' } },
    handler: async (req) => {
      const { before, after } = await master.update(
        req.user!,
        req.params.entity,
        req.params.id,
        req.body.values,
      );
      req.auditContext.objectId = req.params.id;
      req.auditContext.details = { entity: req.params.entity, before, after, reason: req.body.reason };
      return after;
    },
  });

  r.put('/admin/master/metric-weights', {
    schema: {
      tags,
      summary: "Replace a metric's test weights (must sum to 1) from today",
      body: z.object({
        metricCode: z.string().min(1).max(60),
        sportCode: z.string().min(1).max(60).nullable(),
        weights: z
          .array(z.object({ testCode: z.string().min(1).max(60), weight: z.number().min(0).max(1) }))
          .min(1)
          .max(30),
        reason,
      }),
      response: {
        200: z.object({
          before: z.array(z.object({ testCode: z.string(), weight: z.number() })),
          after: z.array(z.object({ testCode: z.string(), weight: z.number() })),
          validFrom: z.string(),
        }),
      },
      security,
    },
    config: { permission: 'config.manage', audit: { object: 'master_data', action: 'master.weights_set' } },
    handler: async (req) => {
      const { reason: why, ...input } = req.body;
      const result = await master.setWeights(req.user!, input);
      req.auditContext.objectId = `${input.metricCode}:${input.sportCode ?? '*'}`;
      req.auditContext.details = { entity: 'metric_test_mappings', ...result, reason: why };
      return result;
    },
  });
}
