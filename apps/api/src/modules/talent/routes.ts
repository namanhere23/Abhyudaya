import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  istToday,
  nominationInputSchema,
  panelMemberInputSchema,
  prospectInputSchema,
  prospectResultsSchema,
  reviewActionSchema,
  selectionDecisionSchema,
  selectionInputSchema,
  trialInputSchema,
  trialScoresSchema,
  selectionScopeInput,
} from '@khel/core';
import { schema as s } from '@khel/db';
import { inArray } from 'drizzle-orm';
import { evidencePackPdf } from './evidence-pdf';
import { selectionReviewRoutes } from './stress-test/routes';
import {
  compareQuery,
  compareView,
  decisionSaved,
  eligiblePanelView,
  evidenceView,
  finalized,
  idSaved,
  makeupView,
  nominationQuery,
  nominationSaved,
  nominationView,
  panelSaved,
  poolBuilt,
  prospectSaved,
  prospectScored,
  published,
  reviewSaved,
  runSummary,
  selectionDetail,
  selectionQuery,
  selectionSummary,
  trialDetail,
  trialScoresSaved,
  trialSummary,
  watchlistEntry,
  watchlistQuery,
} from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });
const candidateParams = z.object({ id: z.uuid(), candidateId: z.uuid() });
const memberParams = z.object({ id: z.uuid(), memberId: z.uuid() });
const prospectParams = z.object({ id: z.uuid(), prospectId: z.uuid() });

/** Talent watchlist, nominations, review, selections with panels and trials (TAL). */
export async function talentRoutes(app: FastifyInstance) {
  await app.register(selectionReviewRoutes);
  const { db, talentRunner, watchlist, nominations, selections, trials } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['talent'];

  /* ------------------------------- watchlist ------------------------------- */
  r.get('/talent/watchlist', {
    schema: {
      tags,
      summary: 'Flagged, nominated and monitored athletes in scope',
      querystring: watchlistQuery,
      response: { 200: z.array(watchlistEntry) },
      security,
    },
    config: { permission: 'talent.nominate' },
    handler: async (req) => watchlist.list(req.user!, req.query),
  });

  r.get('/talent/watchlist/makeup', {
    schema: {
      tags,
      summary: 'Make-up of the watchlist against the eligible pool',
      querystring: watchlistQuery,
      response: { 200: makeupView },
      security,
    },
    config: { permission: 'talent.nominate' },
    handler: async (req) => watchlist.makeup(req.user!, req.query),
  });

  r.get('/talent/athletes/:id', {
    schema: {
      tags,
      summary: 'The evidence behind an athlete’s talent signal',
      params: idParams,
      response: { 200: evidenceView },
      security,
    },
    config: { permission: 'talent.nominate' },
    handler: async (req) => watchlist.evidence(req.user!, req.params.id),
  });

  r.post('/talent/athletes/:id/actions', {
    schema: {
      tags,
      summary: 'Review an athlete: monitor, invite to trials or not now, with a reason',
      params: idParams,
      body: reviewActionSchema,
      response: { 200: reviewSaved },
      security,
    },
    config: { permission: 'talent.review', audit: { object: 'athlete', action: 'talent.review' } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return db.transaction((tx) => nominations.review(req.user!, req.params.id, req.body, tx));
    },
  });

  r.post('/talent/run', {
    schema: {
      tags,
      summary: 'Compute every athlete’s talent signal now',
      response: { 200: runSummary },
      security,
    },
    config: { permission: 'analytics.run', audit: { object: 'talent_run', action: 'talent.run' } },
    handler: async () => talentRunner.run(),
  });

  /* ------------------------------ nominations ------------------------------ */
  r.get('/talent/nominations', {
    schema: {
      tags,
      summary: 'Nominations in scope, soonest deadline first',
      querystring: nominationQuery,
      response: { 200: z.array(nominationView) },
      security,
    },
    config: { permission: 'talent.nominate' },
    handler: async (req) => nominations.list(req.user!, req.query),
  });

  r.post('/talent/nominations', {
    schema: {
      tags,
      summary: 'Nominate an athlete for district review',
      body: nominationInputSchema,
      response: { 201: nominationSaved },
      security,
    },
    config: { permission: 'talent.nominate', audit: { object: 'nomination' } },
    handler: async (req, reply) => {
      const out = await db.transaction((tx) => nominations.create(req.user!, req.body, tx));
      req.auditContext.objectId = out.id;
      return reply.code(201).send(out);
    },
  });

  r.post('/talent/nominations/:id/acknowledge', {
    schema: {
      tags,
      summary: 'Acknowledge a nomination',
      params: idParams,
      response: { 200: nominationSaved },
      security,
    },
    config: {
      permission: 'talent.review',
      audit: { object: 'nomination', action: 'nomination.acknowledge' },
    },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return db.transaction((tx) => nominations.acknowledge(req.user!, req.params.id, tx));
    },
  });

  /* ------------------------------- selections ------------------------------ */
  r.post('/selections/:id/reconcile-scope', {
    schema: { tags, security, params: idParams, body: selectionScopeInput, response: { 200: idSaved } },
    config: { permission: 'selection.manage', audit: false },
    handler: async (req) =>
      db.transaction((tx) => selections.reconcileScope(req.user!, req.params.id, req.body, tx)),
  });
  r.get('/selections', {
    schema: {
      tags,
      summary: 'Selections the user manages or sits on the panel of',
      response: { 200: z.array(selectionSummary) },
      security,
    },
    config: { permission: 'selection.manage|selection.panel' },
    handler: async (req) => selections.list(req.user!),
  });

  r.post('/selections', {
    schema: {
      tags,
      summary: 'Create a selection event',
      body: selectionInputSchema,
      response: { 201: idSaved },
      security,
    },
    config: { permission: 'selection.manage', audit: { object: 'selection' } },
    handler: async (req, reply) => {
      const out = await db.transaction((tx) => selections.create(req.user!, req.body, tx));
      req.auditContext.objectId = out.id;
      return reply.code(201).send(out);
    },
  });

  r.get('/selections/:id', {
    schema: {
      tags,
      summary: 'A selection with masked candidates (names only when a manager unmasks)',
      params: idParams,
      querystring: selectionQuery,
      response: { 200: selectionDetail },
      security,
    },
    config: { permission: 'selection.manage|selection.panel' },
    handler: async (req) => selections.get(req.user!, req.params.id, req.query.unmask ?? false),
  });

  r.post('/selections/:id/pool', {
    schema: {
      tags,
      summary: 'Build the candidate pool from the criteria',
      params: idParams,
      response: { 200: poolBuilt },
      security,
    },
    config: { permission: 'selection.manage', audit: { object: 'selection', action: 'selection.pool' } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return db.transaction((tx) => selections.buildPool(req.user!, req.params.id, tx));
    },
  });

  r.get('/selections/:id/compare', {
    schema: {
      tags,
      summary: 'Compare candidates side by side',
      params: idParams,
      querystring: compareQuery,
      response: { 200: compareView },
      security,
    },
    config: { permission: 'selection.manage|selection.panel' },
    handler: async (req) =>
      selections.compare(
        req.user!,
        req.params.id,
        req.query.ids
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
  });

  r.get('/selections/:id/makeup', {
    schema: {
      tags,
      summary: 'Make-up of the shortlist against the pool',
      params: idParams,
      response: { 200: makeupView },
      security,
    },
    config: { permission: 'selection.manage|selection.panel' },
    handler: async (req) => selections.makeup(req.user!, req.params.id),
  });

  r.post('/selections/:id/panel', {
    schema: {
      tags,
      summary: 'Add a panel member with time-limited access',
      params: idParams,
      body: panelMemberInputSchema,
      response: { 201: panelSaved },
      security,
    },
    config: { permission: 'selection.manage', audit: { object: 'selection', action: 'selection.panel_add' } },
    handler: async (req, reply) => {
      req.auditContext.objectId = req.params.id;
      return reply
        .code(201)
        .send(
          await db.transaction((tx) => selections.addPanelMember(req.user!, req.params.id, req.body, tx)),
        );
    },
  });

  r.get('/selections/:id/panel/eligible', {
    schema: {
      tags,
      summary: 'People who can be added to the panel, with conflicts marked',
      params: idParams,
      response: { 200: eligiblePanelView },
      security,
    },
    config: { permission: 'selection.manage' },
    handler: async (req) => selections.eligiblePanel(req.user!, req.params.id),
  });

  r.delete('/selections/:id/panel/:memberId', {
    schema: {
      tags,
      summary: 'End a panel member’s access now',
      params: memberParams,
      response: { 204: z.null() },
      security,
    },
    config: {
      permission: 'selection.manage',
      audit: { object: 'selection', action: 'selection.panel_remove' },
    },
    handler: async (req, reply) => {
      req.auditContext.objectId = req.params.id;
      await db.transaction((tx) =>
        selections.removePanelMember(req.user!, req.params.id, req.params.memberId, tx),
      );
      return reply.code(204).send(null);
    },
  });

  r.put('/selections/:id/candidates/:candidateId/trial-scores', {
    schema: {
      tags,
      summary: 'Record a candidate’s trial scores',
      params: candidateParams,
      body: trialScoresSchema,
      response: { 200: trialScoresSaved },
      security,
    },
    config: {
      permission: 'selection.manage|selection.panel',
      audit: { object: 'selection_candidate', action: 'selection.trial_scores' },
    },
    handler: async (req) => {
      req.auditContext.objectId = req.params.candidateId;
      return db.transaction((tx) =>
        selections.setTrialScores(req.user!, req.params.id, req.params.candidateId, req.body.scores, tx),
      );
    },
  });

  r.post('/selections/:id/candidates/:candidateId/decision', {
    schema: {
      tags,
      summary: 'Decide on a candidate, with a reason',
      params: candidateParams,
      body: selectionDecisionSchema,
      response: { 200: decisionSaved },
      security,
    },
    config: {
      permission: 'selection.manage|selection.panel',
      audit: { object: 'selection_candidate', action: 'selection.decide' },
    },
    handler: async (req) => {
      req.auditContext.objectId = req.params.candidateId;
      return db.transaction((tx) =>
        selections.decide(req.user!, req.params.id, req.params.candidateId, req.body, tx),
      );
    },
  });

  r.post('/selections/:id/finalize', {
    schema: {
      tags,
      summary: 'Confirm the decisions and tell candidates, families and coaches',
      params: idParams,
      response: { 200: finalized },
      security,
    },
    config: { permission: 'selection.manage', audit: { object: 'selection', action: 'selection.finalize' } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return db.transaction((tx) => selections.finalize(req.user!, req.params.id, tx));
    },
  });

  r.get('/selections/:id/candidates/:candidateId/evidence.pdf', {
    schema: {
      tags,
      summary: 'A candidate’s bilingual evidence pack (PDF)',
      params: candidateParams,
      querystring: selectionQuery,
      security,
    },
    config: {
      permission: 'selection.manage|selection.panel',
      audit: { object: 'selection_candidate', action: 'selection.evidence_export' },
    },
    handler: async (req, reply) => {
      req.auditContext.objectId = req.params.candidateId;
      const { selection: sel, candidate: c } = await selections.candidate(
        req.user!,
        req.params.id,
        req.params.candidateId,
        req.query.unmask ?? false,
      );
      const codes = [...Object.keys(c.snapshot.tests), ...Object.keys(c.trialScores)];
      const names = codes.length
        ? await db
            .selectDistinctOn([s.testVersions.testCode], {
              code: s.testVersions.testCode,
              en: s.testVersions.nameEn,
              hi: s.testVersions.nameHi,
            })
            .from(s.testVersions)
            .where(inArray(s.testVersions.testCode, codes))
        : [];
      const { weights } = await talentRunner.settings();
      const pdf = await evidencePackPdf({
        selection: sel,
        candidate: c,
        testNames: Object.fromEntries(names.map((n) => [n.code, { en: n.en, hi: n.hi }])),
        weights: weights as unknown as Record<string, number>,
        generatedOn: istToday().split('-').reverse().join('-'),
      });
      return reply
        .type('application/pdf')
        .header('content-disposition', `attachment; filename="evidence-${c.maskedCode}.pdf"`)
        .header('cache-control', 'private, no-store')
        .send(pdf);
    },
  });

  /* --------------------------------- trials -------------------------------- */
  r.get('/trials', {
    schema: { tags, summary: 'Trials in scope', response: { 200: z.array(trialSummary) }, security },
    config: { permission: 'trials.manage' },
    handler: async (req) => trials.list(req.user!),
  });

  r.post('/trials', {
    schema: { tags, summary: 'Plan a trial', body: trialInputSchema, response: { 201: idSaved }, security },
    config: { permission: 'trials.manage', audit: { object: 'trial' } },
    handler: async (req, reply) => {
      const out = await db.transaction((tx) => trials.create(req.user!, req.body, tx));
      req.auditContext.objectId = out.id;
      return reply.code(201).send(out);
    },
  });

  r.get('/trials/:id', {
    schema: {
      tags,
      summary: 'A trial with its tests and prospects',
      params: idParams,
      response: { 200: trialDetail },
      security,
    },
    config: { permission: 'trials.manage' },
    handler: async (req) => trials.get(req.user!, req.params.id),
  });

  r.post('/trials/:id/prospects', {
    schema: {
      tags,
      summary: 'Register a prospect with minimal data and consent',
      params: idParams,
      body: prospectInputSchema,
      response: { 201: prospectSaved },
      security,
    },
    config: { permission: 'trials.manage', audit: { object: 'trial_prospect' } },
    handler: async (req, reply) => {
      const out = await db.transaction((tx) => trials.addProspect(req.user!, req.params.id, req.body, tx));
      req.auditContext.objectId = out.id;
      return reply.code(201).send(out);
    },
  });

  r.put('/trials/:id/prospects/:prospectId/results', {
    schema: {
      tags,
      summary: 'Record a prospect’s results and score them',
      params: prospectParams,
      body: prospectResultsSchema,
      response: { 200: prospectScored },
      security,
    },
    config: {
      permission: 'trials.manage',
      audit: { object: 'trial_prospect', action: 'trial_prospect.results' },
    },
    handler: async (req) => {
      req.auditContext.objectId = req.params.prospectId;
      return db.transaction((tx) =>
        trials.recordResults(req.user!, req.params.id, req.params.prospectId, req.body.results, tx),
      );
    },
  });

  r.post('/trials/:id/publish', {
    schema: {
      tags,
      summary: 'Rank the prospects and publish the merit list',
      params: idParams,
      response: { 200: published },
      security,
    },
    config: { permission: 'trials.manage', audit: { object: 'trial', action: 'trial.publish' } },
    handler: async (req) => {
      req.auditContext.objectId = req.params.id;
      return db.transaction((tx) => trials.publish(req.user!, req.params.id, tx));
    },
  });
}
