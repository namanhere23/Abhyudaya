import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  coachNoteInputSchema,
  coachRequestInputSchema,
  developmentPlanInputSchema,
  feedbackResponseSchema,
  planActionUpdateSchema,
  requestDecisionSchema,
  surveyOpenSchema,
} from '@khel/core';
import {
  actionSaved,
  created,
  funnelQuery,
  funnelView,
  historyView,
  meResult,
  mySurveys,
  overdueView,
  planCreated,
  planView,
  positionView,
  profileView,
  requestQuery,
  requestSaved,
  requestView,
  responseSaved,
  reviewView,
  runQuery,
  runResult,
  shareParams,
  shareResult,
  surveyOpened,
  surveyResults,
} from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** Coach development (COA): profile, review with index and funnel, notes, plans, requests, athlete survey. */
export async function coachingRoutes(app: FastifyInstance) {
  const { coachReviewRunner, coachReviews, coachProfile, coachDevelopment, feedbackSurveys } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['coaching'];

  r.post('/coaching/run', {
    schema: {
      tags,
      summary: 'Compute coach summaries and the index for a period (default: every period that is due)',
      querystring: runQuery,
      response: { 200: runResult },
      security,
    },
    config: { permission: 'analytics.run', audit: { object: 'coach_summary', action: 'coaching.run' } },
    handler: async (req) =>
      req.query.periodEnd
        ? [await coachReviewRunner.run(req.query.periodEnd, new Date())]
        : coachReviewRunner.tick(new Date()),
  });

  r.get('/coaching/me', {
    schema: {
      tags,
      summary: 'The coach record of the signed-in coach',
      response: { 200: meResult },
      security,
    },
    config: { permission: 'coach_dev.self' },
    handler: async (req) => ({ coachId: await coachReviews.myCoachId(req.user!) }),
  });

  r.get('/coaching/coaches/:id/profile', {
    schema: {
      tags,
      summary:
        'Coach profile: squads, logging, attendance, test coverage, status mix, metric change (FR-COA-01)',
      params: idParams,
      response: { 200: profileView },
      security,
    },
    config: { permission: 'coaches.view' },
    handler: async (req) => coachProfile.profile(req.user!, req.params.id),
  });

  r.get('/coaching/coaches/:id/review', {
    schema: {
      tags,
      summary: 'Development review: summary and index with uncertainty, context and notes (FR-COA-02, 05)',
      params: idParams,
      response: { 200: reviewView },
      security,
    },
    config: {
      permission: 'coach_dev.view',
      audit: { object: 'coach', action: 'coach_dev.review', sensitive: true },
    },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return coachReviews.review(req.user!, req.params.id);
    },
  });

  r.post('/coaching/coaches/:id/reviews/:periodEnd/share', {
    schema: {
      tags,
      summary: 'Share a review upward before the notes window ends',
      params: shareParams,
      response: { 200: shareResult },
      security,
    },
    config: { permission: 'coach_dev.self', audit: { object: 'coach', action: 'coach_dev.share' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id, details: { periodEnd: req.params.periodEnd } };
      return coachReviews.share(req.user!, req.params.id, req.params.periodEnd);
    },
  });

  r.get('/coaching/coaches/:id/position', {
    schema: {
      tags,
      summary: "The coach's own position against an anonymous distribution (FR-COA-05)",
      params: idParams,
      response: { 200: positionView },
      security,
    },
    config: { permission: 'coach_dev.view' },
    handler: async (req) => coachReviews.selfPosition(req.user!, req.params.id),
  });

  r.get('/coaching/coaches/:id/history', {
    schema: {
      tags,
      summary: "Index over periods and the athletes' mean metric scores over time",
      params: idParams,
      response: { 200: historyView },
      security,
    },
    config: { permission: 'coach_dev.view' },
    handler: async (req) => coachReviews.history(req.user!, req.params.id),
  });

  r.get('/coaching/funnel', {
    schema: {
      tags,
      summary: 'Funnel plot of coaches in scope with control limits; never a ranked list (FR-COA-05)',
      querystring: funnelQuery,
      response: { 200: funnelView },
      security,
    },
    config: {
      permission: 'coach_dev.view',
      audit: { object: 'coach', action: 'coach_dev.funnel', sensitive: true },
    },
    handler: async (req) => coachReviews.funnel(req.user!, req.query),
  });

  /* ------------------------------ notes and plans ------------------------------ */

  r.post('/coaching/coaches/:id/notes', {
    schema: {
      tags,
      summary: 'Add a context note (FR-COA-03)',
      params: idParams,
      body: coachNoteInputSchema,
      response: { 201: created },
      security,
    },
    config: { permission: 'coach_dev.self', audit: { object: 'coach_note', action: 'coach_dev.note' } },
    handler: async (req, reply) => {
      const row = await coachDevelopment.addNote(req.user!, req.params.id, req.body);
      req.auditContext = { objectId: row.id };
      return reply.code(201).send(row);
    },
  });

  r.get('/coaching/coaches/:id/plans', {
    schema: {
      tags,
      summary: 'Development plans with their actions',
      params: idParams,
      response: { 200: planView },
      security,
    },
    config: { permission: 'coach_dev.view' },
    handler: async (req) => coachDevelopment.plans(req.user!, req.params.id),
  });

  r.post('/coaching/coaches/:id/plans', {
    schema: {
      tags,
      summary: 'Record the agreed development plan (FR-COA-04)',
      params: idParams,
      body: developmentPlanInputSchema,
      response: { 201: planCreated },
      security,
    },
    config: {
      permission: 'coach_dev.manage',
      audit: { object: 'development_plan', action: 'coach_dev.plan' },
    },
    handler: async (req, reply) => {
      const row = await coachDevelopment.createPlan(req.user!, req.params.id, req.body);
      req.auditContext = { objectId: row.id };
      return reply.code(201).send(row);
    },
  });

  r.patch('/coaching/plan-actions/:id', {
    schema: {
      tags,
      summary: 'Mark a plan action done or cancelled',
      params: idParams,
      body: planActionUpdateSchema,
      response: { 200: actionSaved },
      security,
    },
    config: {
      permission: 'coach_dev.manage|coach_dev.self',
      audit: { object: 'plan_action', action: 'coach_dev.action' },
    },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id, details: { status: req.body.status } };
      return coachDevelopment.updateAction(req.user!, req.params.id, req.body.status);
    },
  });

  r.get('/coaching/plan-actions/overdue', {
    schema: {
      tags,
      summary: 'Overdue plan actions for coaches in scope',
      response: { 200: overdueView },
      security,
    },
    config: { permission: 'coach_dev.manage' },
    handler: async (req) => coachDevelopment.overdueActions(req.user!),
  });

  /* --------------------------------- requests --------------------------------- */

  r.post('/coaching/coaches/:id/requests', {
    schema: {
      tags,
      summary: 'Request equipment, an assistant or training (FR-COA-06)',
      params: idParams,
      body: coachRequestInputSchema,
      response: { 201: requestSaved },
      security,
    },
    config: { permission: 'coach_dev.self', audit: { object: 'coach_request', action: 'coach_dev.request' } },
    handler: async (req, reply) => {
      const row = await coachDevelopment.createRequest(req.user!, req.params.id, req.body);
      req.auditContext = { objectId: row.id };
      return reply.code(201).send(row);
    },
  });

  r.get('/coaching/requests', {
    schema: {
      tags,
      summary: 'Coach requests: your own, or those of coaches in scope',
      querystring: requestQuery,
      response: { 200: requestView },
      security,
    },
    config: { permission: 'coach_dev.manage|coach_dev.self' },
    handler: async (req) => coachDevelopment.requests(req.user!, req.query),
  });

  r.post('/coaching/requests/:id/decision', {
    schema: {
      tags,
      summary: 'Approve or reject a request, with a reason',
      params: idParams,
      body: requestDecisionSchema,
      response: { 200: requestSaved },
      security,
    },
    config: {
      permission: 'coach_dev.manage',
      audit: { object: 'coach_request', action: 'coach_dev.decision' },
    },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id, details: { decision: req.body.decision } };
      return coachDevelopment.decide(req.user!, req.params.id, req.body);
    },
  });

  /* ---------------------------------- survey ---------------------------------- */

  r.post('/coaching/surveys', {
    schema: {
      tags,
      summary: 'Open the termly athlete feedback survey for coaches in scope (FR-COA-08)',
      body: surveyOpenSchema,
      response: { 200: surveyOpened },
      security,
    },
    config: {
      permission: 'coach_dev.manage',
      audit: { object: 'feedback_survey', action: 'coach_dev.survey' },
    },
    handler: async (req) => feedbackSurveys.open(req.user!, req.body),
  });

  r.get('/coaching/coaches/:id/feedback', {
    schema: {
      tags,
      summary: 'Survey results as aggregates of at least the minimum number of answers',
      params: idParams,
      response: { 200: surveyResults },
      security,
    },
    config: { permission: 'coach_dev.view' },
    handler: async (req) => feedbackSurveys.results(req.user!, req.params.id),
  });

  r.get('/coaching/surveys/mine', {
    schema: {
      tags,
      summary: 'Surveys waiting for the signed-in athlete',
      response: { 200: mySurveys },
      security,
    },
    config: { permission: 'feedback.respond' },
    handler: async (req) => feedbackSurveys.mine(req.user!),
  });

  r.post('/coaching/surveys/:id/responses', {
    schema: {
      tags,
      summary: 'Answer a survey anonymously: fixed items, no free text',
      params: idParams,
      body: feedbackResponseSchema,
      response: { 201: responseSaved },
      security,
    },
    // Not audited: an audit event would tie the athlete to the moment an answer was stored.
    config: { permission: 'feedback.respond', audit: false },
    handler: async (req, reply) =>
      reply.code(201).send(await feedbackSurveys.respond(req.user!, req.params.id, req.body)),
  });
}
