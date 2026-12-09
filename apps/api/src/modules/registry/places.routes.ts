import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  assignmentEndSchema,
  coachInputSchema,
  coachUpdateSchema,
  EMPLOYMENT_TYPES,
  facilityInventorySchema,
  INSTITUTION_TYPES,
  institutionInputSchema,
  institutionUpdateSchema,
  squadAssignmentSchema,
  squadInputSchema,
  squadUpdateSchema,
} from '@khel/core';
import { cardSvg } from './qr';
import type { RegistryServices } from './routes';
import {
  coachDetail,
  coachPage,
  createdResponse,
  idResponse,
  institutionDetail,
  institutionPage,
  listLimit,
  optionalUuid,
  squadDetail,
  squadRow,
} from './schemas';

const security = [{ bearer: [] }];
const idParams = z.object({ id: z.uuid() });
const versionResponse = z.object({ id: z.uuid(), version: z.number().int() });
const flag = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true')
  .optional();

/** Institutions, squads and coaches (PRD FR-REG-05…07). */
export async function placeRoutes(app: FastifyInstance, svc: RegistryServices) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const { institutions, squads, coaches } = svc;

  /* ------------------------------- institutions ------------------------------- */
  const itags = ['registry: institutions'];

  r.get('/institutions', {
    schema: {
      tags: itags,
      summary: 'Institutions in your scope, with Facility Index',
      querystring: z.object({
        q: z.string().trim().max(80).optional(),
        districtId: optionalUuid,
        type: z.enum(INSTITUTION_TYPES).optional(),
        sportId: optionalUuid,
        limit: listLimit,
        cursor: z.string().max(40).optional(),
      }),
      response: { 200: institutionPage },
      security,
    },
    config: { permission: 'institutions.view' },
    handler: async (req) => institutions.list(req.user!, req.query),
  });

  r.post('/institutions', {
    schema: {
      tags: itags,
      summary: 'Add an institution (permanent institution ID)',
      body: institutionInputSchema,
      response: { 201: createdResponse },
      security,
    },
    config: {
      permission: 'institutions.manage',
      audit: { object: 'institution', action: 'institution.create' },
    },
    handler: async (req, reply) => {
      const row = await institutions.create(req.user!, req.body);
      req.auditContext = { objectId: row.id };
      return reply.code(201).send({ id: row.id, humanId: row.humanId });
    },
  });

  r.get('/institutions/:id', {
    schema: {
      tags: itags,
      summary: 'Institution with facilities, Facility Index per sport and squads',
      params: idParams,
      response: { 200: institutionDetail },
      security,
    },
    config: { permission: 'institutions.view' },
    handler: async (req) => institutions.get(req.user!, req.params.id),
  });

  r.patch('/institutions/:id', {
    schema: {
      tags: itags,
      summary: 'Edit an institution',
      params: idParams,
      body: institutionUpdateSchema,
      response: { 200: versionResponse },
      security,
    },
    config: {
      permission: 'institutions.manage',
      audit: { object: 'institution', action: 'institution.update' },
    },
    handler: async (req) => {
      const row = await institutions.update(req.user!, req.params.id, req.body);
      return { id: row.id, version: row.version };
    },
  });

  r.put('/institutions/:id/facilities', {
    schema: {
      tags: itags,
      summary: 'Replace the facility inventory (inspections are kept)',
      params: idParams,
      body: facilityInventorySchema,
      response: { 200: institutionDetail },
      security,
    },
    config: {
      permission: 'facilities.manage',
      audit: { object: 'institution', action: 'facilities.update' },
    },
    handler: async (req) => institutions.setFacilities(req.user!, req.params.id, req.body.items),
  });

  /* ---------------------------------- squads ---------------------------------- */
  const stags = ['registry: squads'];

  r.get('/squads', {
    schema: {
      tags: stags,
      summary: 'Squads in your scope',
      querystring: z.object({
        institutionId: optionalUuid,
        sportId: optionalUuid,
        coachId: optionalUuid,
        active: flag,
      }),
      response: { 200: z.array(squadRow) },
      security,
    },
    config: { permission: 'athletes.view' },
    handler: async (req) => squads.list(req.user!, req.query),
  });

  r.post('/squads', {
    schema: {
      tags: stags,
      summary: 'Create a squad',
      body: squadInputSchema,
      response: { 201: idResponse },
      security,
    },
    config: { permission: 'coaches.manage', audit: { object: 'squad', action: 'squad.create' } },
    handler: async (req, reply) => {
      const row = await squads.create(req.user!, req.body);
      req.auditContext = { objectId: row.id };
      return reply.code(201).send(row);
    },
  });

  r.get('/squads/:id', {
    schema: {
      tags: stags,
      summary: 'Squad with timetable, coaches (current and past) and athletes',
      params: idParams,
      response: { 200: squadDetail },
      security,
    },
    config: { permission: 'athletes.view' },
    handler: async (req) => squads.get(req.user!, req.params.id),
  });

  r.patch('/squads/:id', {
    schema: {
      tags: stags,
      summary: 'Edit name, age band, timetable or status',
      params: idParams,
      body: squadUpdateSchema,
      response: { 200: versionResponse },
      security,
    },
    config: { permission: 'coaches.manage', audit: { object: 'squad', action: 'squad.update' } },
    handler: async (req) => squads.update(req.user!, req.params.id, req.body),
  });

  r.post('/squads/:id/coaches', {
    schema: {
      tags: stags,
      summary: 'Assign a coach from a date',
      params: idParams,
      body: squadAssignmentSchema,
      response: { 201: idResponse },
      security,
    },
    config: { permission: 'coaches.manage', audit: { object: 'squad', action: 'assignment.add' } },
    handler: async (req, reply) =>
      reply.code(201).send(await squads.assign(req.user!, req.params.id, req.body)),
  });

  r.post('/squads/:id/coaches/:assignmentId/end', {
    schema: {
      tags: stags,
      summary: 'End an assignment on a date (history is kept)',
      params: z.object({ id: z.uuid(), assignmentId: z.uuid() }),
      body: assignmentEndSchema,
      response: { 200: idResponse },
      security,
    },
    config: { permission: 'coaches.manage', audit: { object: 'squad', action: 'assignment.end' } },
    handler: async (req) =>
      squads.endAssignment(req.user!, req.params.id, req.params.assignmentId, req.body.validTo),
  });

  /* ---------------------------------- coaches ---------------------------------- */
  const ctags = ['registry: coaches'];

  r.get('/coaches', {
    schema: {
      tags: ctags,
      summary: 'Search coaches in your scope',
      querystring: z.object({
        q: z.string().trim().max(80).optional(),
        sportId: optionalUuid,
        districtId: optionalUuid,
        institutionId: optionalUuid,
        qualification: z.string().trim().max(80).optional(),
        employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
        experienceMin: z.coerce.number().int().min(0).max(60).optional(),
        /** Officials only: the coach's latest shared development category (P15). */
        category: z.enum(['above', 'as_expected', 'below', 'insufficient']).optional(),
        active: flag,
        limit: listLimit,
        cursor: z.string().max(40).optional(),
      }),
      response: { 200: coachPage },
      security,
    },
    config: { permission: 'coaches.view' },
    handler: async (req) => {
      const { category, ...q } = req.query;
      const ids = category
        ? await app.services.coachReviews.coachIdsWithCategory(req.user!, category)
        : undefined;
      return coaches.list(req.user!, { ...q, ids });
    },
  });

  r.post('/coaches', {
    schema: {
      tags: ctags,
      summary: 'Register a coach (permanent Coach ID, optional sign-in)',
      body: coachInputSchema,
      response: { 201: createdResponse },
      security,
    },
    config: { permission: 'coaches.manage', audit: { object: 'coach', action: 'coach.create' } },
    handler: async (req, reply) => {
      const row = await coaches.create(req.user!, req.body);
      req.auditContext = {
        objectId: row.id,
        details: { humanId: row.humanId, createLogin: req.body.createLogin },
      };
      return reply.code(201).send(row);
    },
  });

  r.get('/coaches/by-qr', {
    schema: {
      tags: ctags,
      querystring: z.object({ payload: z.string().min(8).max(2048) }),
      response: { 200: z.object({ id: z.uuid(), humanId: z.string(), journeyUrl: z.url() }) },
      security,
    },
    config: { permission: 'coaches.view', audit: { object: 'coach', action: 'coach.scan', sensitive: true } },
    handler: async (req, reply) => {
      reply.header('Cache-Control', 'private, no-store');
      const row = await coaches.byQr(req.user!, req.query.payload);
      req.auditContext = { objectId: row.id };
      return row;
    },
  });

  r.get('/coaches/:id', {
    schema: {
      tags: ctags,
      summary: 'Coach profile with qualifications and assignment history',
      params: idParams,
      response: { 200: coachDetail },
      security,
    },
    config: { permission: 'coaches.view' },
    handler: async (req) => coaches.get(req.user!, req.params.id),
  });

  r.patch('/coaches/:id', {
    schema: {
      tags: ctags,
      summary: 'Edit a coach',
      params: idParams,
      body: coachUpdateSchema,
      response: { 200: versionResponse },
      security,
    },
    config: { permission: 'coaches.manage', audit: { object: 'coach', action: 'coach.update' } },
    handler: async (req) => coaches.update(req.user!, req.params.id, req.body),
  });

  r.get('/coaches/:id/card.svg', {
    schema: { tags: ctags, summary: 'Printable bilingual coach ID card (SVG)', params: idParams, security },
    config: { permission: 'coaches.view', audit: { object: 'coach', action: 'coach.card', sensitive: true } },
    handler: async (req, reply) =>
      reply
        .type('image/svg+xml; charset=utf-8')
        .send(await cardSvg(await coaches.cardData(req.user!, req.params.id))),
  });
}
