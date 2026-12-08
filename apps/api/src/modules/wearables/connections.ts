import { and, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { istToday, wearableBatch, wearableGrant, wearableSourcesConfig } from '@khel/core';
import { schema as s } from '@khel/db';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors';
import { googleConfigured, revokeGoogle, unseal } from './google-health';
import { retentionCutoff } from './retention';
import { subjectFilter } from './access';
import { ingest } from './storage';
import { params, access } from './route-options';
const a = s.athletes,
  c = s.wearableConnections;
export async function connectionRoutes(app: FastifyInstance) {
  const api = app.withTypeProvider<ZodTypeProvider>(),
    { db, env, config } = app.services;
  api.get('/wearables/own-connections', {
    config: access('wearables.self'),
    handler: async (req) => {
      if (req.user!.role !== 'athlete') throw new ForbiddenError();
      return db
        .select({ athleteId: c.athleteId })
        .from(c)
        .innerJoin(a, eq(a.id, c.athleteId))
        .where(eq(a.userId, req.user!.userId));
    },
  });
  api.get('/wearables/providers', {
    config: access('wearables.self'),
    handler: async () => {
      const sources = wearableSourcesConfig.parse(await config.get('wearables.sources'));
      return {
        file: !env.DEMO_MODE && sources.file,
        google: !env.DEMO_MODE && googleConfigured(env) && sources.googleHealth,
      };
    },
  });
  api.post('/wearables/:id/grant', {
    config: access('wearables.self'),
    schema: { params, body: wearableGrant },
    handler: async (req) => {
      const filter = await subjectFilter(app.services, req.user!, 'wearables.self');
      const { source, metrics, regional } = req.body;
      if (req.user!.role !== 'athlete' || env.DEMO_MODE !== (source === 'simulated'))
        throw new ForbiddenError();
      if (
        source !== 'simulated' &&
        !wearableSourcesConfig.parse(await config.get('wearables.sources'))[source]
      )
        throw new ForbiddenError();
      if (
        source === 'googleHealth' &&
        (!googleConfigured(env) || regional || metrics.some((m) => m !== 'restingHr' && m !== 'rmssd'))
      )
        throw new ForbiddenError();
      if (
        source === 'healthConnect' &&
        (!req.user!.deviceId ||
          metrics.some((m) => m !== 'restingHr' && m !== 'steps' && m !== 'sleepMinutes'))
      )
        throw new ForbiddenError();
      return db.transaction(async (tx) => {
        const [person] = await tx
          .select({ id: a.id })
          .from(a)
          .where(and(eq(a.id, req.params.id), filter))
          .for('update');
        if (!person) throw new NotFoundError();
        const [row] = await tx
          .insert(c)
          .values({
            ...req.body,
            nativeDeviceId: source === 'healthConnect' ? req.user!.deviceId : null,
            athleteId: person.id,
          })
          .onConflictDoNothing()
          .returning({ id: c.id });
        if (!row) throw new ConflictError('Disconnect before replacing a data source');
        return row;
      });
    },
  });
  api.patch('/wearables/:id/sharing', {
    config: access('wearables.self'),
    schema: { params, body: z.object({ coach: z.boolean(), regional: z.boolean() }).strict() },
    handler: async (req) => {
      if (req.user!.role !== 'athlete') throw new ForbiddenError();
      const scoped = db
        .select({ id: a.id })
        .from(a)
        .where(and(eq(a.id, req.params.id), eq(a.userId, req.user!.userId)));
      const [row] = await db
        .update(c)
        .set({ ...req.body, ...(!req.body.coach ? { reviewPending: false } : {}), updatedAt: new Date() })
        .where(
          and(
            sql`${c.athleteId} in (${scoped})`,
            req.body.regional ? sql`${c.source} <> 'googleHealth'` : undefined,
          ),
        )
        .returning({ id: c.id });
      if (!row) throw new NotFoundError();
      return { saved: true };
    },
  });
  api.delete('/wearables/:id/grant', {
    config: access('wearables.self'),
    schema: { params },
    handler: async (req) => {
      if (req.user!.role !== 'athlete') throw new ForbiddenError();
      const k = s.wearableCredentials;
      const credential = await db.transaction(async (tx) => {
        const [row] = await tx
          .select({ id: c.id })
          .from(c)
          .innerJoin(a, eq(a.id, c.athleteId))
          .where(and(eq(c.athleteId, req.params.id), eq(a.userId, req.user!.userId)))
          .for('update');
        if (!row) return;
        const [cred] = await tx.select({ cipher: k.refreshCipher }).from(k).where(eq(k.connectionId, row.id));
        await tx.delete(c).where(eq(c.id, row.id));
        return cred?.cipher ? { id: row.id, cipher: cred.cipher } : undefined;
      });
      let providerRevoked = true;
      if (credential)
        try {
          providerRevoked = await revokeGoogle(
            unseal(env.WEARABLE_TOKEN_KEY!, credential.id, credential.cipher),
          );
        } catch {
          providerRevoked = false;
        }
      return { erased: true, providerRevoked };
    },
  });
  api.post('/wearables/:id/batches', {
    config: access('wearables.self'),
    schema: { params, body: wearableBatch },
    handler: async (req) => {
      const filter = await subjectFilter(app.services, req.user!, 'wearables.self');
      if (env.DEMO_MODE || req.user!.role !== 'athlete') throw new ForbiddenError();
      if (!wearableSourcesConfig.parse(await config.get('wearables.sources')).file)
        throw new ForbiddenError();
      const cutoff = await retentionCutoff(config);
      if (req.body.readings.some((p) => p.date < cutoff))
        throw new ValidationError('Reading is outside the retention window');
      return db.transaction(async (tx) => {
        const [row] = await tx
          .select({ connection: c, birth: a.dateOfBirth })
          .from(c)
          .innerJoin(a, eq(a.id, c.athleteId))
          .where(and(eq(c.id, req.params.id), filter))
          .for('update');
        if (!row || row.connection.source !== 'file') throw new NotFoundError();
        if (
          req.body.readings.some((p) => p.date < row.birth.replace(/^\d{4}/, (y) => String(Number(y) + 18)))
        )
          throw new ForbiddenError();
        return ingest(tx, row.connection, req.body.readings, istToday());
      });
    },
  });
}
