import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  assessmentEventActionSchema,
  assessmentEventInputSchema,
  assessmentEventUpdateSchema,
  evidenceUploadSchema,
  isoDateSchema,
  resultPayloadSchema,
  resultVerificationSchema,
  testVersionInputSchema,
} from '@khel/core';
import { UPLOAD_BODY_LIMIT } from '../../lib/files';
import { FeedbackContext } from './context';
import { AssessmentEvents } from './events';
import { TestLibrary } from './library';
import { ResultReads } from './results';
import { AssessmentSchedules } from './schedules';
import {
  athleteResult,
  batteryView,
  dueView,
  eventView,
  heldResult,
  savedResult,
  stationView,
  testDefinition,
  testDetail,
} from './schemas';
import { scoreSheetHtml } from './sheets';
import { TestStation } from './station';
import { ResultVerification } from './verification';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });
const codeParams = z.object({ code: z.string().regex(/^[A-Z0-9_]{2,40}$/) });
/** Evidence arrives base64-encoded in JSON: room for a 4 MB file plus encoding. */
const fileId = z.object({ fileId: z.uuid() });
const eventStatus = z.enum(['planned', 'in_progress', 'submitted', 'locked']);

/** Assessments (ASM): test library, batteries, test days, results, verification, schedules, sheets. */
export async function assessmentRoutes(app: FastifyInstance) {
  const { db, policy, audit, config, consent, assessment, qr, env, adapters } = app.services;
  const library = new TestLibrary(db, audit);
  const events = new AssessmentEvents(db, policy, audit);
  const context = new FeedbackContext(db, config);
  const station = new TestStation(db, policy, consent, events, library, context);
  const verification = new ResultVerification(db, policy, audit, adapters.storage!);
  const reads = new ResultReads(db, policy);
  const schedules = new AssessmentSchedules(db, policy, config);
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['assessments'];

  /* ------------------------------ test library ------------------------------ */

  r.get('/assessments/tests', {
    schema: {
      tags,
      summary: 'Current version of every test',
      response: { 200: z.array(testDefinition) },
      security,
    },
    config: { permission: 'authenticated' },
    handler: async () => library.list(),
  });

  r.get('/assessments/tests/:code', {
    schema: {
      tags,
      summary: 'A test’s current definition and its versions',
      params: codeParams,
      response: { 200: testDetail },
      security,
    },
    config: { permission: 'authenticated' },
    handler: async (req) => library.get(req.params.code),
  });

  r.put('/assessments/tests/:code', {
    schema: {
      tags,
      summary: 'Save an edited test definition as its next version (results keep theirs)',
      params: codeParams,
      body: testVersionInputSchema,
      response: { 200: testDefinition },
      security,
    },
    config: { permission: 'tests.manage', audit: false },
    handler: async (req) => {
      await db.transaction((tx) => library.saveVersion(req.user!, req.params.code, req.body, tx));
      return (await library.get(req.params.code)).current;
    },
  });

  r.get('/assessments/batteries', {
    schema: {
      tags,
      summary: 'Active batteries and their tests',
      response: { 200: z.array(batteryView) },
      security,
    },
    config: { permission: 'authenticated' },
    handler: async () => library.batteries(),
  });

  /* -------------------------------- test days -------------------------------- */

  r.get('/assessments/events', {
    schema: {
      tags,
      summary: 'Test days in your scope, newest first',
      querystring: z.object({
        from: isoDateSchema.optional(),
        to: isoDateSchema.optional(),
        status: eventStatus.optional(),
        institutionId: z.uuid().optional(),
        squadId: z.uuid().optional(),
      }),
      response: { 200: z.array(eventView) },
      security,
    },
    config: { permission: 'results.view' },
    handler: async (req) => events.list(req.user!, req.query),
  });

  r.post('/assessments/events', {
    schema: {
      tags,
      summary: 'Plan a test day (a retry with the same id returns the same event)',
      body: assessmentEventInputSchema,
      response: { 200: eventView },
      security,
    },
    config: { permission: 'assessments.manage', audit: false },
    handler: async (req) => db.transaction((tx) => events.create(req.user!, req.body, tx)),
  });

  r.get('/assessments/events/:id', {
    schema: { tags, summary: 'One test day', params: idParams, response: { 200: eventView }, security },
    config: { permission: 'results.view' },
    handler: async (req) => events.get(req.user!, req.params.id),
  });

  r.patch('/assessments/events/:id', {
    schema: {
      tags,
      summary: 'Change a test day’s date, battery or conditions',
      params: idParams,
      body: assessmentEventUpdateSchema,
      response: { 200: eventView },
      security,
    },
    config: { permission: 'assessments.manage', audit: false },
    handler: async (req) => db.transaction((tx) => events.update(req.user!, req.params.id, req.body, tx)),
  });

  r.post('/assessments/events/:id/actions', {
    schema: {
      tags,
      summary: 'Start, submit, lock or reopen a test day',
      params: idParams,
      body: assessmentEventActionSchema,
      response: { 200: eventView },
      security,
    },
    config: { permission: 'assessments.manage', audit: false },
    handler: async (req) => db.transaction((tx) => events.act(req.user!, req.params.id, req.body.action, tx)),
  });

  r.get('/assessments/events/:id/station', {
    schema: {
      tags,
      summary:
        'Everything the test-day station needs: roster, batteries, tests, entered results, feedback data',
      params: idParams,
      response: { 200: stationView },
      security,
    },
    config: { permission: 'results.view' },
    handler: async (req) => station.load(req.user!, req.params.id),
  });

  r.get('/assessments/events/:id/sheet.html', {
    schema: {
      tags,
      summary: 'Printable bilingual score sheets with athlete QR codes (HTML)',
      params: idParams,
      security,
    },
    config: {
      permission: 'results.view',
      audit: { object: 'assessment_event', action: 'assessment_event.sheet_print' },
    },
    handler: async (req, reply) =>
      reply
        .type('text/html; charset=utf-8')
        .header('cache-control', 'no-store')
        .send(await scoreSheetHtml(await station.load(req.user!, req.params.id), qr)),
  });

  r.post('/assessments/events/:id/sheet-photo', {
    bodyLimit: UPLOAD_BODY_LIMIT,
    schema: {
      tags,
      summary: 'Attach the photo of a filled paper score sheet',
      params: idParams,
      body: evidenceUploadSchema,
      response: { 200: fileId },
      security,
    },
    config: { permission: 'assessments.manage', audit: false },
    handler: async (req) =>
      db.transaction((tx) => verification.attachToEvent(req.user!, req.params.id, req.body, tx)),
  });

  r.get('/assessments/events/:id/sheet-photo', {
    schema: { tags, summary: 'The attached score-sheet photo', params: idParams, security },
    config: { permission: 'results.view' },
    handler: async (req, reply) => {
      const f = await verification.sheetPhoto(req.user!, req.params.id);
      return reply.type(f.mimeType).header('cache-control', 'private, no-store').send(Buffer.from(f.bytes));
    },
  });

  r.get('/assessments/due', {
    schema: {
      tags,
      summary: 'Athletes due or overdue for the core battery',
      querystring: z.object({
        institutionId: z.uuid().optional(),
        squadId: z.uuid().optional(),
        state: z.enum(['never', 'not_due', 'due', 'overdue', 'alert']).optional(),
      }),
      response: { 200: dueView },
      security,
    },
    config: { permission: 'results.view' },
    handler: async (req) => schedules.due(req.user!, req.query),
  });

  /* --------------------------------- results --------------------------------- */

  r.post('/results', {
    schema: {
      tags,
      summary: 'Record a result (append-only; a correction names the result it supersedes)',
      body: resultPayloadSchema,
      response: { 200: savedResult },
      security,
    },
    config: { permission: 'results.enter', audit: false },
    handler: async (req) => {
      const out = await db.transaction((tx) =>
        assessment.recordResult(req.body, { user: req.user!, tx, isDemo: env.DEMO_MODE }),
      );
      return {
        id: out.row.id,
        value: out.row.value,
        status: out.row.status,
        exceptional: out.row.exceptional,
        verification: out.row.verification,
        created: out.created,
        feedback: out.feedback ?? null,
      };
    },
  });

  r.get('/athletes/:id/results', {
    schema: {
      tags,
      summary: 'An athlete’s results, newest first, corrections included',
      params: idParams,
      querystring: z.object({ testCode: z.string().max(40).optional() }),
      response: { 200: z.array(athleteResult) },
      security,
    },
    config: { permission: 'results.view' },
    handler: async (req) => reads.forAthlete(req.user!, req.params.id, req.query.testCode),
  });

  r.get('/results/held', {
    schema: {
      tags,
      summary: 'Exceptional results waiting for evidence or verification',
      querystring: z.object({ toVerify: z.enum(['true', 'false']).optional() }),
      response: { 200: z.array(heldResult) },
      security,
    },
    config: { permission: 'results.view' },
    handler: async (req) =>
      verification.held(req.user!, req.query.toVerify === 'true' ? 'results.verify' : 'results.view'),
  });

  r.post('/results/:id/evidence', {
    bodyLimit: UPLOAD_BODY_LIMIT,
    schema: {
      tags,
      summary: 'Attach a photo or scan to a result',
      params: idParams,
      body: evidenceUploadSchema,
      response: { 200: fileId },
      security,
    },
    config: { permission: 'results.enter', audit: false },
    handler: async (req) =>
      db.transaction((tx) => verification.attachToResult(req.user!, req.params.id, req.body, tx)),
  });

  r.get('/results/:id/evidence', {
    schema: { tags, summary: 'A result’s evidence file', params: idParams, security },
    config: { permission: 'results.view' },
    handler: async (req, reply) => {
      const f = await verification.evidence(req.user!, req.params.id);
      return reply.type(f.mimeType).header('cache-control', 'private, no-store').send(Buffer.from(f.bytes));
    },
  });

  r.post('/results/:id/verification', {
    schema: {
      tags,
      summary: 'Verify or reject an exceptional result',
      params: idParams,
      body: resultVerificationSchema,
      response: { 200: z.object({ id: z.uuid(), verification: z.enum(['verified', 'rejected']) }) },
      security,
    },
    config: { permission: 'results.verify', audit: false },
    handler: async (req) =>
      db.transaction((tx) =>
        verification.decide(req.user!, req.params.id, req.body.decision, req.body.note ?? null, tx),
      ),
  });
}
