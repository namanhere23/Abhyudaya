import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { RegistryServices } from './routes';
import { CorrectionService } from './corrections';

const tags = ['registry'];
const security = [{ bearer: [] }];
const STATUSES = ['pending', 'approved', 'rejected'] as const;

const correctionSchema = z.object({
  id: z.uuid(),
  athleteId: z.uuid(),
  athleteHumanId: z.string(),
  athleteName: z.string(),
  athleteNameHi: z.string().nullable(),
  field: z.string(),
  oldValue: z.string().nullable(),
  newValue: z.string(),
  status: z.enum(STATUSES),
  decisionReason: z.string().nullable(),
  decidedAt: z.date().nullable(),
  createdAt: z.date(),
});

/** Profile corrections (FR-REG-10): athletes and guardians ask, the institution head decides. Audited in the service. */
export async function correctionRoutes(app: FastifyInstance, svc: RegistryServices) {
  const { config, audit, notifications } = app.services;
  const corrections = new CorrectionService(svc.db, svc.policy, config, audit, notifications, svc.athletes);
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post('/athletes/:id/corrections', {
    schema: {
      tags,
      summary: 'Ask for a correction of a profile field; the institution head approves or rejects it',
      params: z.object({ id: z.uuid() }),
      body: z.object({ field: z.string().min(1).max(40), newValue: z.string().trim().min(1).max(200) }),
      response: { 201: z.object({ id: z.uuid(), status: z.enum(STATUSES) }) },
      security,
    },
    config: { permission: 'corrections.request', audit: false },
    handler: async (req, reply) =>
      reply.code(201).send(await corrections.request(req.user!, req.params.id, req.body)),
  });

  r.get('/corrections/fields', {
    schema: {
      tags,
      summary: 'Profile fields that may be corrected (registry.correctable_fields)',
      response: { 200: z.array(z.string()) },
      security,
    },
    config: { permission: 'corrections.request|corrections.decide' },
    handler: async () => corrections.fields(),
  });

  r.get('/corrections', {
    schema: {
      tags,
      summary: 'Corrections you may decide, or your own requests',
      querystring: z.object({ status: z.enum(STATUSES).optional(), athleteId: z.uuid().optional() }),
      response: { 200: z.array(correctionSchema) },
      security,
    },
    config: { permission: 'corrections.request|corrections.decide' },
    handler: async (req) => corrections.list(req.user!, req.query),
  });

  r.post('/corrections/:id/decision', {
    schema: {
      tags,
      summary: 'Approve (the profile changes at once) or reject with a reason',
      params: z.object({ id: z.uuid() }),
      body: z.object({ approve: z.boolean(), reason: z.string().trim().max(500).nullable().optional() }),
      response: { 200: z.object({ id: z.uuid(), status: z.enum(STATUSES) }) },
      security,
    },
    config: { permission: 'corrections.decide', audit: false },
    handler: async (req) => corrections.decide(req.user!, req.params.id, req.body),
  });
}
