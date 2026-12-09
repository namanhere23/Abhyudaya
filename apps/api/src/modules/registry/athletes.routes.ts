import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  athleteInputSchema,
  athleteUpdateSchema,
  consentInputSchema,
  consentOtpRequestSchema,
  consentWithdrawSchema,
  enrolmentChangeSchema,
  enrolmentCreateSchema,
  guardianInputSchema,
  mergeSchema,
  SEXES,
} from '@khel/core';
import type { Lang } from '@khel/i18n';
import { cardSvg } from './qr';
import type { RegistryServices } from './routes';
import {
  athleteDetail,
  athletePage,
  createdResponse,
  duplicateCandidate,
  idResponse,
  listLimit,
  optionalUuid,
} from './schemas';

const tags = ['registry: athletes'];
const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });

export async function athleteRoutes(app: FastifyInstance, svc: RegistryServices) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { athletes, enrolments, consent, db } = svc;

  r.get('/athletes', {
    schema: {
      tags,
      summary: 'Search athletes in your scope (name in either script or ID, plus filters)',
      querystring: z.object({
        q: z.string().trim().max(80).optional(),
        sportId: optionalUuid,
        institutionId: optionalUuid,
        districtId: optionalUuid,
        squadId: optionalUuid,
        coachId: optionalUuid,
        sex: z.enum(SEXES).optional(),
        ageMin: z.coerce.number().int().min(0).max(80).optional(),
        ageMax: z.coerce.number().int().min(0).max(80).optional(),
        status: z.enum(['active', 'exited', 'merged']).optional(),
        consent: z.enum(['none', 'core', 'full', 'withdrawn']).optional(),
        limit: listLimit,
        cursor: z.string().max(40).optional(),
      }),
      response: { 200: athletePage },
      security,
    },
    config: { permission: 'athletes.view' },
    handler: async (req) => athletes.list(req.user!, req.query),
  });

  r.get('/athletes/by-qr', {
    schema: {
      tags,
      summary: 'Resolve a scanned ID card to an athlete in your scope',
      querystring: z.object({ payload: z.string().min(8).max(2048) }),
      response: { 200: z.object({ id: z.uuid(), humanId: z.string(), journeyUrl: z.url() }) },
      security,
    },
    config: {
      permission: 'athletes.view',
      audit: { object: 'athlete', action: 'athlete.scan', sensitive: true },
    },
    handler: async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const row = await athletes.byQr(req.user!, req.query.payload);
      req.auditContext = { objectId: row.id };
      return row;
    },
  });

  r.post('/athletes/duplicates', {
    schema: {
      tags,
      summary: 'Possible duplicates for a registration (checked again on save)',
      body: z.object({
        nameEn: z.string().trim().min(1).max(120),
        nameHi: z.string().trim().max(120).nullable().optional(),
        dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        sex: z.enum(SEXES),
        institutionId: z.uuid(),
        phone: z.string().max(20).nullable().optional(),
        guardians: z.array(z.object({ phone: z.string().max(20) })).default([]),
      }),
      response: { 200: z.object({ candidates: z.array(duplicateCandidate) }) },
      security,
    },
    config: { permission: 'athletes.manage', audit: false },
    handler: async (req) => ({
      candidates: await athletes.checkDuplicates(req.user!, {
        ...req.body,
        guardians: req.body.guardians.map((g) => ({
          name: '',
          relationship: '',
          phone: g.phone,
          isPrimary: false,
        })),
      }),
    }),
  });

  r.post('/athletes', {
    schema: {
      tags,
      summary: 'Register an athlete: permanent State Athlete ID, guardians, enrolment and consent',
      body: athleteInputSchema,
      response: { 201: createdResponse },
      security,
    },
    config: { permission: 'athletes.manage', audit: { object: 'athlete', action: 'athlete.create' } },
    handler: async (req, reply) => {
      const created = await athletes.create(req.user!, req.body);
      req.auditContext = { objectId: created.id, details: { humanId: created.humanId } };
      return reply.code(201).send(created);
    },
  });

  r.get('/athletes/:id', {
    schema: {
      tags,
      summary: 'Athlete profile',
      params: idParams,
      response: { 200: athleteDetail },
      security,
    },
    config: {
      permission: 'athletes.view',
      audit: { object: 'athlete', action: 'athlete.view', sensitive: true },
    },
    handler: async (req) => athletes.get(req.user!, req.params.id),
  });

  r.patch('/athletes/:id', {
    schema: {
      tags,
      summary: 'Edit profile fields',
      params: idParams,
      body: athleteUpdateSchema,
      response: { 200: z.object({ id: z.uuid(), version: z.number().int() }) },
      security,
    },
    config: { permission: 'athletes.manage', audit: { object: 'athlete', action: 'athlete.update' } },
    handler: async (req) => {
      req.auditContext = { details: { fields: Object.keys(req.body).filter((k) => k !== 'version') } };
      return athletes.update(req.user!, req.params.id, req.body);
    },
  });

  r.get('/athletes/:id/card.svg', {
    schema: { tags, summary: 'Printable bilingual ID card with signed QR (SVG)', params: idParams, security },
    config: {
      permission: 'athletes.view',
      audit: { object: 'athlete', action: 'athlete.card', sensitive: true },
    },
    handler: async (req, reply) =>
      reply
        .type('image/svg+xml; charset=utf-8')
        .send(await cardSvg(await athletes.cardData(req.user!, req.params.id))),
  });

  /* -------------------------------- guardians -------------------------------- */

  r.post('/athletes/:id/guardians', {
    schema: {
      tags,
      summary: 'Add a guardian',
      params: idParams,
      body: guardianInputSchema,
      response: { 201: idResponse },
      security,
    },
    config: { permission: 'athletes.manage', audit: { object: 'athlete', action: 'guardian.add' } },
    handler: async (req, reply) =>
      reply.code(201).send(await athletes.addGuardian(req.user!, req.params.id, req.body)),
  });

  const guardianParams = z.object({ id: z.uuid(), guardianId: z.uuid() });
  r.put('/athletes/:id/guardians/:guardianId', {
    schema: {
      tags,
      summary: 'Edit a guardian',
      params: guardianParams,
      body: guardianInputSchema,
      response: { 200: idResponse },
      security,
    },
    config: { permission: 'athletes.manage', audit: { object: 'athlete', action: 'guardian.update' } },
    handler: async (req) =>
      athletes.updateGuardian(req.user!, req.params.id, req.params.guardianId, req.body),
  });

  r.delete('/athletes/:id/guardians/:guardianId', {
    schema: {
      tags,
      summary: 'Remove a guardian (a minor keeps at least one)',
      params: guardianParams,
      response: { 204: z.null() },
      security,
    },
    config: { permission: 'athletes.manage', audit: { object: 'athlete', action: 'guardian.remove' } },
    handler: async (req, reply) => {
      await athletes.removeGuardian(req.user!, req.params.id, req.params.guardianId);
      return reply.code(204).send(null);
    },
  });

  /* -------------------------------- enrolments -------------------------------- */

  r.post('/athletes/:id/enrolments', {
    schema: {
      tags,
      summary: 'Enrol in another sport or institution',
      params: idParams,
      body: enrolmentCreateSchema,
      response: { 201: idResponse },
      security,
    },
    config: { permission: 'athletes.manage', audit: { object: 'athlete', action: 'enrolment.add' } },
    handler: async (req, reply) => {
      const user = req.user!;
      await svc.policy.assertAthlete(user, 'athletes.manage', req.params.id);
      const row = await db.transaction((tx) => enrolments.add(user, req.params.id, req.body, tx));
      return reply.code(201).send({ id: row.id });
    },
  });

  r.post('/enrolments/:id/change', {
    schema: {
      tags,
      summary: 'Leave, return, exit (with reason) or transfer; history is kept',
      params: idParams,
      body: enrolmentChangeSchema,
      response: { 200: z.object({ athleteId: z.uuid(), enrolmentId: z.uuid() }) },
      security,
    },
    config: { permission: 'athletes.manage', audit: { object: 'enrolment', action: 'enrolment.change' } },
    handler: async (req) => {
      req.auditContext = { details: { status: req.body.status, reasonCode: req.body.reasonCode ?? null } };
      return enrolments.change(req.user!, req.params.id, req.body);
    },
  });

  /* --------------------------------- consent --------------------------------- */

  r.post('/consents/otp', {
    schema: {
      tags,
      summary: "Send a consent code to the guardian's (or adult athlete's) phone",
      body: consentOtpRequestSchema.extend({
        athleteName: z.string().trim().min(1).max(120),
        lang: z.enum(['en', 'hi']).default('hi'),
      }),
      response: {
        200: z.object({ otpId: z.uuid(), expiresIn: z.number().int(), demoCode: z.string().optional() }),
      },
      security,
    },
    config: { permission: 'consent.manage', audit: { object: 'consent', action: 'consent.otp' } },
    handler: async (req) => consent.sendOtp(req.body.phone, req.body.athleteName, req.body.lang as Lang),
  });

  r.post('/athletes/:id/consents', {
    schema: {
      tags,
      summary: 'Record consent (purposes, notice version, method)',
      params: idParams,
      body: consentInputSchema,
      response: { 201: idResponse },
      security,
    },
    config: { permission: 'consent.manage', audit: { object: 'athlete', action: 'consent.record' } },
    handler: async (req, reply) => {
      const user = req.user!;
      await svc.policy.assertAthlete(user, 'consent.manage', req.params.id);
      const otp = await consent.verifyOtp(req.body);
      const row = await db.transaction((tx) => consent.record(user, req.params.id, req.body, otp, tx));
      req.auditContext = {
        details: {
          purposes: req.body.purposes,
          method: req.body.method,
          noticeVersion: req.body.noticeVersion,
        },
      };
      return reply.code(201).send({ id: row.id });
    },
  });

  r.post('/athletes/:id/consents/withdraw', {
    schema: {
      tags,
      summary: 'Withdraw consent purposes; devices stop that capture at their next sync',
      params: idParams,
      body: consentWithdrawSchema,
      response: { 200: z.object({ purposes: z.array(z.string()) }) },
      security,
    },
    config: { permission: 'consent.manage', audit: { object: 'athlete', action: 'consent.withdraw' } },
    handler: async (req) => {
      const user = req.user!;
      await svc.policy.assertAthlete(user, 'consent.manage', req.params.id);
      req.auditContext = { details: { purposes: req.body.purposes, note: req.body.note ?? null } };
      return {
        purposes: await db.transaction((tx) => consent.withdraw(req.params.id, req.body.purposes, tx)),
      };
    },
  });

  /* ---------------------------------- merge ---------------------------------- */

  r.post('/athletes/:id/merge', {
    schema: {
      tags,
      summary: 'Merge this duplicate registration into another record',
      params: idParams,
      body: mergeSchema,
      response: { 200: idResponse },
      security,
    },
    config: { permission: 'athletes.manage', audit: { object: 'athlete', action: 'athlete.merge' } },
    handler: async (req) => {
      req.auditContext = { details: { into: req.body.intoAthleteId, note: req.body.note ?? null } };
      return athletes.merge(req.user!, req.params.id, req.body.intoAthleteId, req.body.note);
    },
  });
}
