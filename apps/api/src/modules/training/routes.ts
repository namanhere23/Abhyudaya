import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { asc, eq, isNull, or } from 'drizzle-orm';
import { z } from 'zod';
import {
  approvalDecisionSchema,
  injuryInputSchema,
  injuryUpdateSchema,
  isoDateSchema,
  sessionSaveSchema,
  SESSION_WAV_MAX_BYTES,
  voiceAudioInputSchema,
  voiceParseInputSchema,
  wellnessInputSchema,
} from '@khel/core';
import { schema as s } from '@khel/db';
import { InjuryService, WellnessService } from './health';
import { TrainingReads } from './reads';
import { MetaSessionVoice } from './meta-voice';
import {
  athleteSummarySchema,
  historyEntry,
  injuryListItem,
  injuryView,
  institutionSummarySchema,
  rosterEntry,
  sessionDetail,
  sessionRow,
  squadSummarySchema,
  templateSchema,
  todaySchema,
  voiceDraftSchema,
  wellnessView,
} from './schemas';
import { TrainingSummaries } from './summaries';
import { VoiceService } from './voice';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });
const optionalUuid = z.uuid().optional();
const weeks = z.coerce.number().int().min(1).max(52).default(4);
const flag = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();

/** Training log (TRN): Today, sessions and attendance, approvals, summaries, injuries, wellness, voice. */
export async function trainingRoutes(app: FastifyInstance) {
  const { db, policy, config, consent, training } = app.services;
  const reads = new TrainingReads(db, policy, config);
  const summaries = new TrainingSummaries(db, policy, config);
  const injuries = new InjuryService(db, policy);
  const wellness = new WellnessService(db, policy, config, consent);
  const meta = new MetaSessionVoice(app.services.env);
  const voice = new VoiceService(db, policy, config, reads, meta);
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['training'];

  r.get('/training/today', {
    schema: {
      tags,
      summary: 'Your squads with today’s timetabled sessions, what is logged, and follow-ups waiting',
      querystring: z.object({ date: isoDateSchema.optional() }),
      response: { 200: todaySchema },
      security,
    },
    config: { permission: 'training.view' },
    handler: async (req) => reads.today(req.user!, req.query.date),
  });

  r.get('/training/sessions', {
    schema: {
      tags,
      summary: 'Sessions in your scope, newest first',
      querystring: z.object({
        squadId: optionalUuid,
        from: isoDateSchema.optional(),
        to: isoDateSchema.optional(),
        approval: z.enum(['not_required', 'pending', 'approved', 'rejected']).optional(),
        limit: z.coerce.number().int().min(1).max(200).default(50),
      }),
      response: { 200: z.array(sessionRow) },
      security,
    },
    config: { permission: 'training.view' },
    handler: async (req) => reads.list(req.user!, req.query),
  });

  r.get('/training/sessions/:id', {
    schema: {
      tags,
      summary: 'A session with its roster, marks, consent and what you may do',
      params: idParams,
      response: { 200: sessionDetail },
      security,
    },
    config: { permission: 'training.view' },
    handler: async (req) => reads.get(req.user!, req.params.id),
  });

  r.put('/training/sessions/:id', {
    schema: {
      tags,
      summary: 'Create or edit a session and save changed marks together (late entries wait for approval)',
      params: idParams,
      body: sessionSaveSchema,
      response: {
        200: z.object({ id: z.uuid(), version: z.number(), approvalStatus: z.string(), load: z.number() }),
      },
      security,
    },
    // The service audits the session and each mark with before/after values.
    config: { permission: 'training.record', audit: false },
    handler: async (req) => {
      const row = await training.saveSession(req.user!, req.params.id, req.body);
      return { id: row.id, version: row.version, approvalStatus: row.approvalStatus, load: row.load };
    },
  });

  r.post('/training/sessions/:id/decision', {
    schema: {
      tags,
      summary: 'Approve or reject a late entry',
      params: idParams,
      body: approvalDecisionSchema,
      response: { 200: z.object({ id: z.uuid(), approvalStatus: z.string(), version: z.number() }) },
      security,
    },
    config: { permission: 'training.approve', audit: false },
    handler: async (req) => {
      const row = await training.decide(req.user!, req.params.id, req.body.decision, req.body.note ?? null);
      return { id: row.id, approvalStatus: row.approvalStatus, version: row.version };
    },
  });

  r.get('/training/sessions/:id/history', {
    schema: {
      tags,
      summary: 'Every change to the session and its marks, with before and after values',
      params: idParams,
      response: { 200: z.array(historyEntry) },
      security,
    },
    config: { permission: 'training.view' },
    handler: async (req) => reads.history(req.user!, req.params.id),
  });

  r.get('/training/squads/:id/roster', {
    schema: {
      tags,
      summary: 'A squad and the athletes who can be marked, for logging a new session',
      params: idParams,
      response: {
        200: z.object({
          squadId: z.uuid(),
          name: z.string(),
          sportId: z.uuid(),
          institutionName: z.string(),
          timetable: z.array(z.object({ weekday: z.number(), start: z.string(), minutes: z.number() })),
          lateEntryDays: z.number(),
          canEdit: z.boolean(),
          roster: z.array(rosterEntry),
        }),
      },
      security,
    },
    config: { permission: 'training.view' },
    handler: async (req) => reads.squadRoster(req.user!, req.params.id),
  });

  r.get('/training/templates', {
    schema: {
      tags,
      summary: 'Session templates from the sport library',
      querystring: z.object({ sportId: optionalUuid }),
      response: { 200: z.array(templateSchema) },
      security,
    },
    config: { permission: 'training.record' },
    handler: async (req) => {
      const t = s.sessionTemplates;
      return db
        .select({
          id: t.id,
          code: t.code,
          name: t.name,
          nameHi: t.nameHi,
          sportId: t.sportId,
          typeTags: t.typeTags,
          defaultMinutes: t.defaultMinutes,
          defaultRpe: t.defaultRpe,
        })
        .from(t)
        .where(req.query.sportId ? or(eq(t.sportId, req.query.sportId), isNull(t.sportId)) : undefined)
        .orderBy(asc(t.name));
    },
  });

  /* ------------------------------- summaries ------------------------------- */

  r.get('/training/summary/athletes/:id', {
    schema: {
      tags,
      summary: 'An athlete’s attendance (4 weeks, season), absence flag and weekly load',
      params: idParams,
      response: { 200: athleteSummarySchema },
      security,
    },
    config: { permission: 'training.view' },
    handler: async (req) => summaries.athlete(req.user!, req.params.id),
  });

  r.get('/training/summary/squads/:id', {
    schema: {
      tags,
      summary: 'A squad’s attendance by athlete with absence flags, and weekly load',
      params: idParams,
      querystring: z.object({ weeks }),
      response: { 200: squadSummarySchema },
      security,
    },
    config: { permission: 'training.view' },
    handler: async (req) => summaries.squad(req.user!, req.params.id, req.query.weeks),
  });

  r.get('/training/summary/institutions/:id', {
    schema: {
      tags,
      summary: 'Sessions, minutes, load, attendance and flagged athletes per squad',
      params: idParams,
      querystring: z.object({ weeks }),
      response: { 200: institutionSummarySchema },
      security,
    },
    config: { permission: 'training.view' },
    handler: async (req) => summaries.institution(req.user!, req.params.id, req.query.weeks),
  });

  /* -------------------------------- injuries -------------------------------- */

  r.get('/injuries', {
    schema: {
      tags: ['training: injuries'],
      summary: 'Injuries of athletes in your scope (medical notes for medical roles only)',
      querystring: z.object({ athleteId: optionalUuid, squadId: optionalUuid, open: flag }),
      response: { 200: z.array(injuryListItem) },
      security,
    },
    config: { permission: 'athletes.view' },
    handler: async (req) => injuries.list(req.user!, req.query),
  });

  r.post('/injuries', {
    schema: {
      tags: ['training: injuries'],
      summary: 'Record an injury',
      body: injuryInputSchema,
      response: { 201: injuryView },
      security,
    },
    config: { permission: 'injuries.record', audit: { object: 'injury', action: 'injury.create' } },
    handler: async (req, reply) => {
      const row = await injuries.create(req.user!, req.body);
      req.auditContext = { objectId: row.id, details: { athleteId: row.athleteId, bodyArea: row.bodyArea } };
      return reply.code(201).send(row);
    },
  });

  r.patch('/injuries/:id', {
    schema: {
      tags: ['training: injuries'],
      summary: 'Update an injury (return to training, expected return, medical notes)',
      params: idParams,
      body: injuryUpdateSchema,
      response: { 200: injuryView },
      security,
    },
    config: { permission: 'injuries.record', audit: { object: 'injury', action: 'injury.update' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return injuries.update(req.user!, req.params.id, req.body);
    },
  });

  /* -------------------------------- wellness -------------------------------- */

  r.post('/wellness', {
    schema: {
      tags: ['training: wellness'],
      summary: 'Submit a wellness check-in (one per athlete per day; a second one replaces the first)',
      body: wellnessInputSchema,
      response: { 200: wellnessView.extend({ flags: z.array(z.string()) }) },
      security,
    },
    config: { permission: 'wellness.submit', audit: { object: 'wellness', action: 'wellness.submit' } },
    handler: async (req) => {
      const row = await wellness.submit(req.user!, req.body);
      req.auditContext = { objectId: row.id, details: { athleteId: row.athleteId, redFlag: row.redFlag } };
      return row;
    },
  });

  r.get('/athletes/:id/wellness', {
    schema: {
      tags: ['training: wellness'],
      summary: 'An athlete’s recent check-ins',
      params: idParams,
      querystring: z.object({ days: z.coerce.number().int().min(1).max(366).default(28) }),
      response: { 200: z.array(wellnessView) },
      security,
    },
    config: { permission: 'athletes.view' },
    handler: async (req) => wellness.list(req.user!, req.params.id, req.query.days),
  });

  r.get('/wellness/flags', {
    schema: {
      tags: ['training: wellness'],
      summary: 'Red-flag check-ins from the last week that nobody has followed up',
      querystring: z.object({ squadId: optionalUuid }),
      response: {
        200: z.array(wellnessView.extend({ athleteName: z.string(), athleteNameHi: z.string().nullable() })),
      },
      security,
    },
    config: { permission: 'athletes.view' },
    handler: async (req) => wellness.flags(req.user!, req.query),
  });

  r.post('/wellness/:id/follow-up', {
    schema: {
      tags: ['training: wellness'],
      summary: 'Mark a red flag as followed up',
      params: idParams,
      response: { 200: wellnessView },
      security,
    },
    config: { permission: 'training.record', audit: { object: 'wellness', action: 'wellness.follow_up' } },
    handler: async (req) => {
      req.auditContext = { objectId: req.params.id };
      return wellness.followUp(req.user!, req.params.id);
    },
  });

  /* ---------------------------------- voice ---------------------------------- */

  r.post('/training/voice/transcribe', {
    bodyLimit: Math.ceil(SESSION_WAV_MAX_BYTES / 3) * 4 + 1024,
    schema: {
      tags,
      summary: 'Transcribe a session recording with Meta',
      security,
      body: voiceAudioInputSchema,
      response: { 200: z.object({ transcript: z.string(), model: z.string() }) },
    },
    config: { permission: 'training.record', audit: { object: 'session_transcription', sensitive: true } },
    handler: (req) => voice.transcribe(req.user!, req.body.squadId, req.body.audio, req.body.locale),
  });

  r.post('/training/voice/parse', {
    schema: {
      tags,
      summary: 'Draft session fields from a coach’s message or follow-up reply',
      body: voiceParseInputSchema,
      response: { 200: voiceDraftSchema },
      security,
    },
    config: { permission: 'training.record' },
    handler: async (req) =>
      voice.parse(req.user!, req.body.squadId, req.body.transcript, req.body.useMeta, req.body.replyTo),
  });

  // Vocabulary for parsing on a device (the mobile app parses offline with the same core parser).
  r.get('/training/voice/vocabulary', {
    schema: {
      tags,
      summary: 'Session types, absence reasons, body areas and effort anchors for on-device parsing',
      response: {
        200: z.object({
          metaAvailable: z.boolean(),
          sessionTypes: z.array(z.tuple([z.string(), z.string(), z.string()])),
          absenceReasons: z.array(z.tuple([z.string(), z.string(), z.string()])),
          bodyAreas: z.array(z.tuple([z.string(), z.string(), z.string()])),
          rpeAnchors: z.array(z.tuple([z.number(), z.string(), z.string()])),
        }),
      },
      security,
    },
    config: { permission: 'training.record' },
    handler: async () => {
      const v = await voice.vocabulary();
      const copy = <T extends readonly unknown[]>(xs: readonly T[]) =>
        xs.map((x) => [...x] as unknown as [...T]);
      return {
        metaAvailable: meta.configured,
        sessionTypes: copy(v.sessionTypes),
        absenceReasons: copy(v.absenceReasons),
        bodyAreas: copy(v.bodyAreas),
        rpeAnchors: copy(v.rpeAnchors),
      };
    },
  });
}
