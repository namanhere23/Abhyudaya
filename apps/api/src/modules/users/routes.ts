import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { loginPhoneSchema, ROLES, SCOPE_LEVELS } from '@khel/core';
import { UsersService } from './service';

const tags = ['users'];
const security = [{ bearer: [] }];

const positionRowSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  titleHi: z.string().nullable(),
  role: z.enum(ROLES),
  scopeLevel: z.enum(SCOPE_LEVELS),
  scopeId: z.uuid().nullable(),
  isActive: z.boolean(),
  holderUserId: z.uuid().nullable(),
  holderName: z.string().nullable(),
  holderPhone: z.string().nullable(),
});

const createOfficialSchema = z.object({
  displayName: z.string().trim().min(2).max(120),
  displayNameHi: z.string().trim().max(120).optional(),
  phone: loginPhoneSchema.optional(),
  email: z.email().optional(),
  password: z.string().min(10, 'Use at least 10 characters').max(200).optional(),
  requiresOtp: z.boolean().default(true),
  preferredLang: z.enum(['en', 'hi']).optional(),
  role: z.enum(ROLES),
  scopeLevel: z.enum(SCOPE_LEVELS),
  scopeId: z.uuid().nullable(),
  title: z.string().trim().min(3).max(200),
  titleHi: z.string().trim().max(200).optional(),
});

export async function usersRoutes(app: FastifyInstance) {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const users = new UsersService(app.services.db, app.services.policy);

  r.get('/users/positions', {
    schema: {
      tags,
      summary: 'Positions in your scope',
      querystring: z.object({
        q: z.string().max(100).optional(),
        limit: z.coerce.number().int().min(1).max(500).default(100),
      }),
      response: { 200: z.array(positionRowSchema) },
      security,
    },
    config: { permission: 'users.manage' },
    handler: async (req) => users.listPositions(req.user!, req.query.q, req.query.limit),
  });

  r.post('/users', {
    schema: {
      tags,
      summary: 'Create an official account with its position',
      body: createOfficialSchema,
      response: { 201: z.object({ userId: z.uuid(), positionId: z.uuid() }) },
      security,
    },
    config: { permission: 'users.manage', audit: { object: 'user', action: 'user.created' } },
    handler: async (req, reply) => {
      const created = await users.createOfficial(req.user!, {
        ...req.body,
        preferredLang:
          req.body.preferredLang ?? (await app.services.config.get<'en' | 'hi'>('ui.default_language')),
      });
      req.auditContext.objectId = created.userId;
      req.auditContext.details = {
        role: req.body.role,
        scopeLevel: req.body.scopeLevel,
        scopeId: req.body.scopeId,
      };
      return reply.code(201).send(created);
    },
  });

  r.post('/users/positions/:id/transfer', {
    schema: {
      tags,
      summary: 'Hand a position to a new holder',
      params: z.object({ id: z.uuid() }),
      body: z.object({ userId: z.uuid() }),
      response: {
        200: z.object({
          positionId: z.uuid(),
          previousHolderUserId: z.uuid().nullable(),
          holderUserId: z.uuid(),
        }),
      },
      security,
    },
    config: { permission: 'users.manage', audit: { object: 'position', action: 'position.transferred' } },
    handler: async (req) => {
      const result = await users.transferPosition(req.user!, req.params.id, req.body.userId);
      req.auditContext.details = { from: result.previousHolderUserId, to: result.holderUserId };
      return result;
    },
  });

  r.put('/users/:id/active', {
    schema: {
      tags,
      summary: 'Activate or deactivate an account',
      params: z.object({ id: z.uuid() }),
      body: z.object({ active: z.boolean() }),
      response: { 204: z.null() },
      security,
    },
    config: { permission: 'users.manage', audit: { object: 'user', action: 'user.activation_changed' } },
    handler: async (req, reply) => {
      await users.setActive(req.user!, req.params.id, req.body.active);
      req.auditContext.details = { active: req.body.active };
      return reply.code(204).send(null);
    },
  });
}
