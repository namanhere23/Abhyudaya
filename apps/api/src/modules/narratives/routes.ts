import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  athleteDraftInput,
  decisionInput,
  editInput,
  narrativeList,
  narrativeView,
  reportDraftInput,
  reportListQuery,
} from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** AI-drafted narratives (NAR): drafts, edits and approval before anyone outside staff reads them. */
export async function narrativeRoutes(app: FastifyInstance) {
  const { narratives } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['narratives'];

  r.get('/athletes/:id/narratives', {
    schema: {
      tags,
      summary:
        'Athlete summaries: every version for reviewers; only the latest approved text per language for the athlete and guardian (FR-NAR-01, 03)',
      params: idParams,
      response: { 200: narrativeList },
      security,
    },
    config: { permission: 'athletes.view' },
    handler: async (req) => narratives.forAthlete(req.user!, req.params.id),
  });

  r.post('/athletes/:id/narratives', {
    schema: {
      tags,
      summary:
        "Draft a summary of the athlete's month: AI-written from pseudonymised facts and checked, or the template (FR-NAR-01, 02, 04)",
      params: idParams,
      body: athleteDraftInput,
      response: { 201: narrativeView },
      security,
    },
    config: { permission: 'narratives.approve', audit: { object: 'narrative', action: 'narrative.draft' } },
    handler: async (req, reply) => {
      const row = await narratives.draftAthlete(req.user!, req.params.id, req.body);
      req.auditContext = { objectId: row.id };
      return reply.code(201).send(row);
    },
  });

  r.get('/narratives', {
    schema: {
      tags,
      summary: 'Versions of the narrative section of an institution or district monthly report',
      querystring: reportListQuery,
      response: { 200: narrativeList },
      security,
    },
    config: { permission: 'narratives.approve' },
    handler: async (req) => narratives.forReport(req.user!, req.query),
  });

  r.post('/narratives', {
    schema: {
      tags,
      summary: 'Draft the narrative section of an institution or district monthly report (FR-NAR-02)',
      body: reportDraftInput,
      response: { 201: narrativeView },
      security,
    },
    config: { permission: 'narratives.approve', audit: { object: 'narrative', action: 'narrative.draft' } },
    handler: async (req, reply) => {
      const row = await narratives.draftReport(req.user!, req.body);
      req.auditContext = { objectId: row.id };
      return reply.code(201).send(row);
    },
  });

  r.patch('/narratives/:id', {
    schema: {
      tags,
      summary: 'Edit the wording of a draft; the AI draft is kept alongside',
      params: idParams,
      body: editInput,
      response: { 200: narrativeView },
      security,
    },
    config: { permission: 'narratives.approve', audit: { object: 'narrative', action: 'narrative.edit' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return narratives.edit(req.user!, req.params.id, req.body.text);
    },
  });

  r.post('/narratives/:id/decision', {
    schema: {
      tags,
      summary: 'Approve or reject a draft (FR-NAR-03)',
      params: idParams,
      body: decisionInput,
      response: { 200: narrativeView },
      security,
    },
    config: { permission: 'narratives.approve', audit: { object: 'narrative', action: 'narrative.decide' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return narratives.decide(req.user!, req.params.id, req.body);
    },
  });
}
