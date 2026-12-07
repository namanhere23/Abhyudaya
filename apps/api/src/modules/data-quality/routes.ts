import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { actionInput, actionResult, issueList, issueQuery, scoreQuery, scoreView } from './schemas';

const security = [{ bearer: [] }];

/** Data-quality workbench (PRD S12): issue queue, actions with notes, Institution Data Quality Scores. */
export async function dataQualityRoutes(app: FastifyInstance) {
  const { dataQuality } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['data-quality'];

  r.get('/data-quality/issues', {
    schema: {
      tags,
      summary: 'Data-quality issues in scope, most severe first',
      querystring: issueQuery,
      response: { 200: issueList },
      security,
    },
    config: { permission: 'dq.workbench' },
    handler: async (req) => dataQuality.issues(req.user!, req.query),
  });

  r.post('/data-quality/issues/:id/action', {
    schema: {
      tags,
      summary: 'Verify, mark corrected, dismiss or request a retest, with a note',
      params: z.object({ id: z.uuid() }),
      body: actionInput,
      response: { 200: actionResult },
      security,
    },
    config: { permission: 'dq.workbench', audit: { object: 'dq_issue', action: 'dq.action' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id, details: { action: req.body.action } };
      return dataQuality.act(req.user!, req.params.id, req.body.action, req.body.note);
    },
  });

  r.get('/data-quality/scores', {
    schema: {
      tags,
      summary: 'Institution Data Quality Scores in scope with components and history',
      querystring: scoreQuery,
      response: { 200: scoreView },
      security,
    },
    config: { permission: 'dq.workbench' },
    handler: async (req) => dataQuality.scores(req.user!, req.query),
  });
}
