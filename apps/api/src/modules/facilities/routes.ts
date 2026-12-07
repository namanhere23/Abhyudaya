import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { inspectionHistory, inspectionInput, inspectionSaved, overviewQuery, overviewView } from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** Facility monitoring: inventory, index and inspections across institutions in scope. */
export async function facilityRoutes(app: FastifyInstance) {
  const { facilityMonitor } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['facilities'];

  r.get('/facilities/overview', {
    schema: {
      tags,
      summary:
        'Facility Index, condition mix, inspections due and equipment requests for institutions in scope',
      querystring: overviewQuery,
      response: { 200: overviewView },
      security,
    },
    config: { permission: 'dashboards.view' },
    handler: async (req) => facilityMonitor.overview(req.user!, req.query),
  });

  r.get('/facilities/:id/inspections', {
    schema: {
      tags,
      summary: 'Inspection history of a facility item',
      params: idParams,
      response: { 200: inspectionHistory },
      security,
    },
    config: { permission: 'dashboards.view' },
    handler: async (req) => facilityMonitor.history(req.user!, req.params.id),
  });

  r.post('/facilities/:id/inspections', {
    schema: {
      tags,
      summary: 'Record an inspection; the latest one sets the condition',
      params: idParams,
      body: inspectionInput,
      response: { 201: inspectionSaved },
      security,
    },
    config: { permission: 'facilities.manage', audit: { object: 'facility', action: 'facilities.inspect' } },
    handler: async (req, reply) => {
      req.auditContext = { objectId: req.params.id, details: { condition: req.body.condition } };
      return reply.code(201).send(await facilityMonitor.inspect(req.user!, req.params.id, req.body));
    },
  });
}
