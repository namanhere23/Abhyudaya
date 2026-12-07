import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  boutInputSchema,
  bulkVerifySchema,
  competitionDecisionSchema,
  competitionInputSchema,
  competitionResultBatchSchema,
  competitionResultPayloadSchema,
  evidenceUploadSchema,
  extractionRowReviewSchema,
  sheetUploadSchema,
  verifyDecisionSchema,
} from '@khel/core';
import { schema as s } from '@khel/db';
import { asc, eq } from 'drizzle-orm';
import { ValidationError } from '../../lib/errors';
import { UPLOAD_BODY_LIMIT } from '../../lib/files';
import { CompetitionCalendar } from './calendar';
import { ResultExtraction } from './extraction';
import { BoutsAndRatings } from './ratings';
import {
  athleteRecord,
  batchSaved,
  boutSaved,
  calendarQuery,
  competitionDetail,
  competitionSaved,
  competitionView,
  extractionSummary,
  extractionView,
  resultSaved,
  resultView,
  sportEventView,
  verifyOutcome,
} from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

/** Competitions, results, verification, bouts and ratings, and result-sheet extraction (CMP). */
export async function competitionRoutes(app: FastifyInstance) {
  const { db, policy, audit, config, adapters, competition: results } = app.services;
  const calendar = new CompetitionCalendar(db, policy, audit);
  const bouts = new BoutsAndRatings(db, policy, config);
  const extraction = new ResultExtraction(
    db,
    policy,
    audit,
    config,
    adapters.storage!,
    adapters.sheetExtractor!,
    results,
  );
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['competitions'];

  /* ------------------------------- calendar ------------------------------- */

  r.get('/competitions', {
    schema: {
      tags,
      summary: 'The competition calendar',
      querystring: calendarQuery,
      response: { 200: z.array(competitionView) },
      security,
    },
    config: { permission: 'competitions.view' },
    handler: async (req) => calendar.list(req.user!, req.query),
  });

  r.get('/competitions/:id', {
    schema: {
      tags,
      summary: 'One competition',
      params: idParams,
      response: { 200: competitionDetail },
      security,
    },
    config: { permission: 'competitions.view' },
    handler: async (req) => calendar.get(req.user!, req.params.id),
  });

  r.post('/competitions', {
    schema: {
      tags,
      summary: 'Add a competition (approved at once for an approver in scope, otherwise proposed)',
      body: competitionInputSchema,
      response: { 201: competitionSaved },
      security,
    },
    config: { permission: 'competitions.manage', audit: { object: 'competition' } },
    handler: async (req, reply) => {
      const row = await db.transaction((tx) => calendar.create(req.user!, req.body, tx));
      req.auditContext.objectId = row.id;
      return reply.code(201).send(row);
    },
  });

  r.post('/competitions/:id/decision', {
    schema: {
      tags,
      summary: 'Approve or reject a proposed competition',
      params: idParams,
      body: competitionDecisionSchema,
      response: { 200: competitionSaved },
      security,
    },
    config: { permission: 'competitions.approve', audit: false },
    handler: async (req) =>
      db.transaction((tx) =>
        calendar.decide(req.user!, req.params.id, req.body.decision, req.body.note ?? null, tx),
      ),
  });

  r.get('/sport-events', {
    schema: {
      tags,
      summary: 'Events of every sport, for result entry',
      querystring: z.object({ sportId: z.uuid().optional() }),
      response: { 200: z.array(sportEventView) },
      security,
    },
    config: { permission: 'competitions.view' },
    handler: async (req) => {
      const e = s.sportEvents;
      return db
        .select({
          id: e.id,
          sportId: e.sportId,
          code: e.code,
          name: e.name,
          nameHi: e.nameHi,
          unit: e.unit,
          direction: e.direction,
        })
        .from(e)
        .where(req.query.sportId ? eq(e.sportId, req.query.sportId) : undefined)
        .orderBy(asc(e.name));
    },
  });

  /* -------------------------------- results ------------------------------- */

  r.get('/competitions/:id/results', {
    schema: {
      tags,
      summary: 'Results of a competition (athletes in scope)',
      params: idParams,
      response: { 200: z.array(resultView) },
      security,
    },
    config: { permission: 'competitions.view' },
    handler: async (req) => {
      await calendar.get(req.user!, req.params.id);
      return results.forCompetition(req.user!, req.params.id);
    },
  });

  r.post('/competitions/:id/results', {
    schema: {
      tags,
      summary: 'Enter one result, or a correction of one (append-only)',
      params: idParams,
      body: competitionResultPayloadSchema,
      response: { 201: resultSaved },
      security,
    },
    config: { permission: 'competitions.manage', audit: { object: 'competition_result' } },
    handler: async (req, reply) => {
      if (req.body.competitionId !== req.params.id)
        throw new ValidationError('The result is for another competition', [
          { path: 'competitionId', message: 'Must match the URL' },
        ]);
      const { row } = await db.transaction((tx) => results.record(req.body, { user: req.user!, tx }));
      req.auditContext.objectId = row.id;
      return reply.code(201).send(row);
    },
  });

  r.post('/competitions/:id/results/batch', {
    bodyLimit: UPLOAD_BODY_LIMIT,
    schema: {
      tags,
      summary: 'Enter a grid of results in one step (all are kept or none)',
      params: idParams,
      body: competitionResultBatchSchema,
      response: { 201: batchSaved },
      security,
    },
    config: { permission: 'competitions.manage', audit: { object: 'competition' } },
    handler: async (req, reply) => {
      if (req.body.results.some((x) => x.competitionId !== req.params.id))
        throw new ValidationError('Every result must be for this competition', [
          { path: 'results', message: 'competitionId must match the URL' },
        ]);
      req.auditContext.objectId = req.params.id;
      const out = await db.transaction((tx) => results.recordBatch(req.user!, req.body.results, tx));
      return reply.code(201).send(out);
    },
  });

  r.get('/competition-results/queue', {
    schema: {
      tags,
      summary: 'Results waiting for verification in scope, oldest first',
      response: { 200: z.array(resultView) },
      security,
    },
    config: { permission: 'results.verify' },
    handler: async (req) => results.queue(req.user!),
  });

  r.post('/competition-results/:id/verification', {
    schema: {
      tags,
      summary: 'Verify or reject one result',
      params: idParams,
      body: verifyDecisionSchema,
      response: { 200: verifyOutcome },
      security,
    },
    config: { permission: 'results.verify', audit: false },
    handler: async (req) =>
      db.transaction((tx) =>
        results.verify(req.user!, [req.params.id], req.body.decision, req.body.note ?? null, tx),
      ),
  });

  r.post('/competition-results/verification', {
    schema: {
      tags,
      summary: 'Verify or reject many results; each skipped one says why',
      body: bulkVerifySchema,
      response: { 200: verifyOutcome },
      security,
    },
    config: { permission: 'results.verify', audit: false },
    handler: async (req) =>
      db.transaction((tx) =>
        results.verify(req.user!, req.body.ids, req.body.decision, req.body.note ?? null, tx),
      ),
  });

  r.post('/competition-results/:id/evidence', {
    bodyLimit: UPLOAD_BODY_LIMIT,
    schema: {
      tags,
      summary: 'Attach a certificate, result sheet or photo to a result',
      params: idParams,
      body: evidenceUploadSchema,
      response: { 200: z.object({ fileId: z.uuid() }) },
      security,
    },
    config: { permission: 'competitions.manage', audit: false },
    handler: async (req) =>
      db.transaction((tx) => results.attachEvidence(req.user!, req.params.id, req.body, tx)),
  });

  r.get('/competition-results/:id/evidence', {
    schema: { tags, summary: 'A result’s evidence file', params: idParams, security },
    config: { permission: 'competitions.view' },
    handler: async (req, reply) => {
      const f = await results.evidence(req.user!, req.params.id);
      return reply.type(f.mimeType).header('cache-control', 'private, no-store').send(Buffer.from(f.bytes));
    },
  });

  r.get('/athletes/:id/competition-record', {
    schema: {
      tags,
      summary: "An athlete's competition results, bouts and ratings",
      params: idParams,
      response: { 200: athleteRecord },
      security,
    },
    config: { permission: 'competitions.view' },
    handler: async (req) => {
      const [res, b] = await Promise.all([
        results.forAthlete(req.user!, req.params.id),
        bouts.forAthlete(req.user!, req.params.id),
      ]);
      return { results: res, ...b };
    },
  });

  /* --------------------------- bouts and ratings -------------------------- */

  r.post('/bouts', {
    schema: {
      tags,
      summary: 'Record a bout of a head-to-head sport',
      body: boutInputSchema,
      response: { 201: boutSaved },
      security,
    },
    config: { permission: 'competitions.manage', audit: { object: 'bout' } },
    handler: async (req, reply) => {
      const row = await db.transaction((tx) => bouts.record(req.user!, req.body, tx));
      req.auditContext.objectId = row.id;
      return reply.code(201).send(row);
    },
  });

  r.post('/ratings/recompute', {
    schema: {
      tags,
      summary: 'Rebuild Glicko-2 ratings of every head-to-head sport from its bouts',
      response: { 200: z.object({ sports: z.number(), snapshots: z.number() }) },
      security,
    },
    config: { permission: 'analytics.run', audit: { object: 'ratings' } },
    handler: async () => bouts.recompute(),
  });

  /* ------------------------------ extraction ------------------------------ */

  r.post('/competitions/:id/extractions', {
    bodyLimit: UPLOAD_BODY_LIMIT,
    schema: {
      tags,
      summary: 'Upload a result sheet; its rows come back for review, nothing is saved as a result yet',
      params: idParams,
      body: sheetUploadSchema,
      response: { 201: extractionView },
      security,
    },
    config: { permission: 'competitions.manage', audit: { object: 'extraction_job' } },
    handler: async (req, reply) => {
      const job = await extraction.upload(req.user!, req.params.id, req.body);
      req.auditContext.objectId = job.id;
      return reply.code(201).send(job);
    },
  });

  r.get('/competitions/:id/extractions', {
    schema: {
      tags,
      summary: 'Your sheet uploads for a competition',
      params: idParams,
      response: { 200: z.array(extractionSummary) },
      security,
    },
    config: { permission: 'competitions.manage' },
    handler: async (req) => extraction.list(req.user!, req.params.id),
  });

  r.get('/extractions/:id', {
    schema: {
      tags,
      summary: 'An extraction with its rows and suggested matches',
      params: idParams,
      response: { 200: extractionView },
      security,
    },
    config: { permission: 'competitions.manage' },
    handler: async (req) => extraction.get(req.user!, req.params.id),
  });

  r.patch('/extractions/:id/rows/:rowNo', {
    schema: {
      tags,
      summary: 'Confirm, correct or reject one extracted row',
      params: z.object({ id: z.uuid(), rowNo: z.coerce.number().int().min(1) }),
      body: extractionRowReviewSchema,
      response: { 200: extractionView },
      security,
    },
    config: { permission: 'competitions.manage', audit: false },
    handler: async (req) => extraction.review(req.user!, req.params.id, req.params.rowNo, req.body),
  });

  r.post('/extractions/:id/complete', {
    schema: {
      tags,
      summary: 'Save every confirmed row as a result; every row must be confirmed or rejected first',
      params: idParams,
      response: { 200: batchSaved },
      security,
    },
    config: { permission: 'competitions.manage', audit: false },
    handler: async (req) => extraction.complete(req.user!, req.params.id),
  });
}
