import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { DPR_KINDS, DprService } from './dpr';
import { GrievanceService } from './grievances';
import {
  consentRegistry,
  consentRegistryQuery,
  dprClose,
  dprInput,
  dprList,
  dprView,
  grievanceInput,
  grievanceList,
  grievanceView,
} from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** Grievances (FR-ADM-07), data-principal requests (FR-ADM-05, FR-REG-10) and the consent registry. */
export async function governanceRoutes(app: FastifyInstance) {
  const { db, policy, config, notifications } = app.services;
  const grievances = new GrievanceService(db, policy, config, notifications);
  const dpr = new DprService(db, policy, config, notifications);
  const r = app.withTypeProvider<ZodTypeProvider>();

  r.post('/grievances', {
    schema: {
      tags: ['governance'],
      summary: 'File a grievance; the acknowledgement number is issued at once',
      body: grievanceInput,
      response: { 201: grievanceView },
      security,
    },
    config: {
      permission: 'grievances.submit',
      audit: { object: 'grievance', action: 'grievance.submitted' },
    },
    handler: async (req, reply) => {
      const g = await grievances.submit(req.user!, req.body);
      req.auditContext.objectId = g.id;
      req.auditContext.details = { ackNumber: g.ackNumber, category: g.category };
      return reply.code(201).send(g);
    },
  });

  r.get('/grievances', {
    schema: {
      tags: ['governance'],
      summary: 'Grievances you handle (in scope), or the ones you filed',
      querystring: z.object({ status: z.enum(['open', 'resolved']).optional() }),
      response: { 200: grievanceList },
      security,
    },
    config: { permission: 'grievances.handle|grievances.submit' },
    handler: async (req) => grievances.list(req.user!, req.query),
  });

  r.post('/grievances/:id/resolve', {
    schema: {
      tags: ['governance'],
      summary: 'Resolve a grievance; the person who filed it is told',
      params: idParams,
      body: z.object({ resolution: z.string().trim().min(5).max(4000) }),
      response: { 200: grievanceView },
      security,
    },
    config: { permission: 'grievances.handle', audit: { object: 'grievance', action: 'grievance.resolved' } },
    handler: async (req) => grievances.resolve(req.user!, req.params.id, req.body.resolution),
  });

  r.post('/privacy/requests', {
    schema: {
      tags: ['governance'],
      summary: 'File a data-principal request (access, correction, erasure, nomination) for an athlete',
      body: dprInput,
      response: { 201: dprView },
      security,
    },
    config: { permission: 'portal.view', audit: { object: 'dpr', action: 'dpr.filed' } },
    handler: async (req, reply) => {
      const d = await dpr.create(req.user!, req.body);
      req.auditContext.objectId = d.id;
      req.auditContext.details = { kind: d.kind, athleteId: d.athleteId };
      return reply.code(201).send(d);
    },
  });

  r.get('/privacy/requests', {
    schema: {
      tags: ['governance'],
      summary: 'Data-principal requests with deadline countdowns (handlers see all; others their own)',
      querystring: z.object({
        status: z.enum(['open', 'closed']).optional(),
        kind: z.enum(DPR_KINDS).optional(),
      }),
      response: { 200: dprList },
      security,
    },
    config: { permission: 'dpr.handle|portal.view' },
    handler: async (req) => dpr.list(req.user!, req.query),
  });

  r.post('/privacy/requests/:id/close', {
    schema: {
      tags: ['governance'],
      summary: 'Close a data-principal request as completed or refused, with the response',
      params: idParams,
      body: dprClose,
      response: { 200: dprView },
      security,
    },
    config: { permission: 'dpr.handle', audit: { object: 'dpr', action: 'dpr.closed' } },
    handler: async (req) => {
      req.auditContext.details = { outcome: req.body.outcome };
      return dpr.close(req.user!, req.params.id, req.body);
    },
  });

  r.get('/privacy/consents', {
    schema: {
      tags: ['governance'],
      summary: 'Consent registry: every consent record in scope with purposes and withdrawals',
      querystring: consentRegistryQuery,
      response: { 200: consentRegistry },
      security,
    },
    config: {
      permission: 'consent.manage',
      audit: { sensitive: true, object: 'consent', action: 'consent.registry_viewed' },
    },
    handler: async (req) => dpr.consents(req.user!, req.query),
  });
}
