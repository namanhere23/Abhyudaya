import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { notificationPreferencesSchema } from '@khel/core';
import { AUTHENTICATED } from '../../policy/types';

const security = [{ bearer: [] }];

const inboxItem = z.object({
  id: z.uuid(),
  template: z.string(),
  title: z.string(),
  body: z.string(),
  link: z.string().nullable(),
  createdAt: z.date(),
  readAt: z.date().nullable(),
});

/** The signed-in user's notification inbox, preferences and push token (FR-ALR-06). */
export async function notificationRoutes(app: FastifyInstance) {
  const { db, notifications } = app.services;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const tags = ['notifications'];

  r.get('/notifications', {
    schema: {
      tags,
      summary: 'In-app notifications, newest first, with the unread count',
      querystring: z.object({
        unread: z.stringbool().optional(),
        limit: z.coerce.number().int().min(1).max(200).optional(),
      }),
      response: { 200: z.object({ items: z.array(inboxItem), unread: z.number() }) },
      security,
    },
    config: { permission: AUTHENTICATED },
    handler: async (req) => notifications.inbox(req.user!.userId, req.query),
  });

  r.post('/notifications/:id/read', {
    schema: {
      tags,
      summary: 'Mark one notification read',
      params: z.object({ id: z.uuid() }),
      response: { 200: z.object({ updated: z.number() }) },
      security,
    },
    config: { permission: AUTHENTICATED, audit: false },
    handler: async (req) => ({ updated: await notifications.markRead(req.user!.userId, req.params.id) }),
  });

  r.post('/notifications/read-all', {
    schema: {
      tags,
      summary: 'Mark every notification read',
      response: { 200: z.object({ updated: z.number() }) },
      security,
    },
    config: { permission: AUTHENTICATED, audit: false },
    handler: async (req) => ({ updated: await notifications.markRead(req.user!.userId, null) }),
  });

  r.get('/notifications/preferences', {
    schema: {
      tags,
      summary: 'Channels the user receives besides the in-app inbox',
      response: { 200: notificationPreferencesSchema },
      security,
    },
    config: { permission: AUTHENTICATED },
    handler: async (req) => notifications.preferences(req.user!.userId),
  });

  r.put('/notifications/preferences', {
    schema: {
      tags,
      summary: 'Save channel preferences; WhatsApp off records an opt-out',
      body: notificationPreferencesSchema,
      response: { 200: notificationPreferencesSchema },
      security,
    },
    config: { permission: AUTHENTICATED, audit: { object: 'notification_preferences' } },
    handler: async (req) => {
      req.auditContext.objectId = req.user!.userId;
      return db.transaction((tx) => notifications.setPreferences(req.user!.userId, req.body, tx));
    },
  });

  r.put('/devices/:id/push-token', {
    schema: {
      tags,
      summary: "Register (or clear) the Expo push token of one of the user's devices",
      params: z.object({ id: z.uuid() }),
      body: z.object({ token: z.string().min(10).max(300).nullable() }),
      response: { 204: z.null() },
      security,
    },
    config: { permission: AUTHENTICATED, audit: { object: 'device' } },
    handler: async (req, reply) => {
      req.auditContext.objectId = req.params.id;
      await notifications.setPushToken(req.user!.userId, req.params.id, req.body.token);
      return reply.code(204).send(null);
    },
  });
}
