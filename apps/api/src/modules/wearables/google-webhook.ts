import { createHash, timingSafeEqual } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { schema as s } from '@khel/db';
import { PUBLIC } from '../../policy/types';
import { UnauthorizedError, ValidationError } from '../../lib/errors';
import { googleAccountHash } from './google-health';
import { signatureVerifier } from './google-signature';

const batch = z
  .array(
    z.object({ data: z.object({ healthUserId: z.string().min(1).max(128), dataType: z.string().max(100) }) }),
  )
  .min(1)
  .max(99);
export async function googleWebhookRoutes(app: FastifyInstance) {
  const { env, db } = app.services;
  if (env.DEMO_MODE || !env.WEARABLE_GOOGLE_WEBHOOK_SECRET || !env.WEARABLE_TOKEN_KEY) return;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  const expected = digest('Bearer ' + env.WEARABLE_GOOGLE_WEBHOOK_SECRET),
    verify = signatureVerifier();
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, buf, done) => done(null, buf));
  app.post('/wearables/google/notifications', {
    bodyLimit: 512 * 1024,
    config: {
      permission: PUBLIC,
      googleWebhook: true,
      idempotency: false,
      audit: { object: 'wearable_provider_delivery' },
    },
    onRequest: async (req) => {
      if (!timingSafeEqual(expected, digest(req.headers.authorization ?? ''))) throw new UnauthorizedError();
    },
    handler: async (req, reply) => {
      const body = req.body as Buffer;
      let value: unknown;
      try {
        value = JSON.parse(body.toString('utf8'));
      } catch {
        throw new ValidationError('Invalid notification');
      }
      if (
        z
          .object({ type: z.literal('verification') })
          .strict()
          .safeParse(value).success
      )
        return reply.code(200).send();
      await verify(body, req.headers['google-health-api-signature']);
      const notices = batch.parse(value),
        k = s.wearableCredentials,
        c = s.wearableConnections;
      await db.transaction(async (tx) => {
        for (const { data } of notices) {
          const identity = googleAccountHash(env.WEARABLE_TOKEN_KEY!, data.healthUserId);
          if (data.dataType === 'user-deleted' || data.dataType === 'user-revoked-access') {
            await tx
              .delete(c)
              .where(
                inArray(c.id, tx.select({ id: k.connectionId }).from(k).where(eq(k.accountHash, identity))),
              );
          } else if (['daily-resting-heart-rate', 'daily-heart-rate-variability'].includes(data.dataType)) {
            await tx
              .update(k)
              .set({ refreshDue: new Date() })
              .where(and(eq(k.accountHash, identity)));
          }
        }
      });
      return reply.code(204).send();
    },
  });
}
