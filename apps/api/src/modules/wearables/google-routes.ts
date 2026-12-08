import { createHash, randomBytes } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { addDays, isoDate, istToday, wearableSourcesConfig, wearableSettings } from '@khel/core';
import { schema as s } from '@khel/db';
import type { AuthUser } from '../../policy/types';
import { ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { subjectFilter } from './access';
import {
  googleAccountHash,
  googleIdentity,
  googleConfigured,
  googleDays,
  googleScope,
  googleTokens,
  seal,
  unseal,
} from './google-health';
import { retentionCutoff } from './retention';
import { reconcileDays } from './reconcile';

export async function googleRoutes(app: FastifyInstance) {
  const { env, db, config } = app.services,
    api = app.withTypeProvider<ZodTypeProvider>();
  const a = s.athletes,
    c = s.wearableConnections,
    k = s.wearableCredentials;
  const route = {
    permission: 'wearables.self',
    idempotency: false as const,
    audit: { object: 'wearable_google', sensitive: true },
  };
  const params = z.object({ id: z.uuid() });
  async function owner(u: AuthUser, id: string) {
    if (!googleConfigured(env) || env.DEMO_MODE || u.role !== 'athlete') throw new ForbiddenError();
    if (!wearableSourcesConfig.parse(await config.get('wearables.sources')).googleHealth)
      throw new ForbiddenError();
    const filter = await subjectFilter(app.services, u, 'wearables.self');
    const [r] = await db
      .select({ connection: c, birth: a.dateOfBirth })
      .from(c)
      .innerJoin(a, eq(a.id, c.athleteId))
      .where(and(eq(c.id, id), eq(c.source, 'googleHealth'), filter));
    if (!r) throw new NotFoundError();
    return r;
  }
  api.get('/wearables/:id/google/status', {
    config: route,
    schema: { params },
    handler: async (req) => {
      await owner(req.user!, req.params.id);
      const [cred] = await db
        .select({ due: k.refreshDue, authorized: sql<boolean>`${k.refreshCipher} is not null` })
        .from(k)
        .where(eq(k.connectionId, req.params.id));
      return { due: !!cred?.due, authorized: !!cred?.authorized };
    },
  });
  api.post('/wearables/:id/google/start', {
    config: route,
    schema: { params },
    handler: async (req) => {
      const { id } = req.params;
      await owner(req.user!, id);
      const verifier = randomBytes(32).toString('base64url'),
        state = randomBytes(32).toString('base64url');
      const challenge = seal(
        env.WEARABLE_TOKEN_KEY!,
        id,
        JSON.stringify({ state, verifier, expires: Date.now() + 600000, position: req.user!.positionId }),
      );
      const pending = await db
        .insert(k)
        .values({ connectionId: id, challenge })
        .onConflictDoUpdate({ target: k.connectionId, set: { challenge }, setWhere: isNull(k.refreshCipher) })
        .returning({ id: k.id });
      if (!pending.length) throw new ConflictError('Disconnect before replacing the Google account');
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({
        client_id: env.WEARABLE_GOOGLE_CLIENT_ID!,
        redirect_uri: env.WEARABLE_GOOGLE_REDIRECT_URI!,
        response_type: 'code',
        scope: googleScope,
        access_type: 'offline',
        prompt: 'consent',
        state,
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      }).toString();
      return { url: url.toString() };
    },
  });
  api.post('/wearables/:id/google/finish', {
    config: route,
    schema: { params, body: z.object({ code: z.string().min(1).max(4096), state: z.string().max(128) }) },
    handler: async (req) => {
      const { id } = req.params;
      await owner(req.user!, id);
      const [cred] = await db.select().from(k).where(eq(k.connectionId, id));
      if (!cred?.challenge) throw new ForbiddenError();
      const challenge = JSON.parse(unseal(env.WEARABLE_TOKEN_KEY!, id, cred.challenge)) as {
        state: string;
        verifier: string;
        expires: number;
        position: string;
      };
      if (
        challenge.state !== req.body.state ||
        challenge.expires < Date.now() ||
        challenge.position !== req.user!.positionId
      )
        throw new ForbiddenError();
      const used = await db
        .update(k)
        .set({ challenge: null })
        .where(and(eq(k.id, cred.id), eq(k.challenge, cred.challenge)))
        .returning({ id: k.id });
      if (!used.length) throw new ConflictError('Authorization already consumed');
      const tokens = await googleTokens(env, {
        grant_type: 'authorization_code',
        code: req.body.code,
        redirect_uri: env.WEARABLE_GOOGLE_REDIRECT_URI!,
        code_verifier: challenge.verifier,
      });
      if (!tokens.refresh_token) throw new ConflictError('Reconnect to grant offline access');
      await owner(req.user!, id);
      const accountHash = googleAccountHash(
        env.WEARABLE_TOKEN_KEY!,
        await googleIdentity(tokens.access_token),
      );
      const saved = await db
        .update(k)
        .set({ accountHash, refreshCipher: seal(env.WEARABLE_TOKEN_KEY!, id, tokens.refresh_token) })
        .where(and(eq(k.id, cred.id), isNull(k.challenge), isNull(k.refreshCipher)))
        .returning({ id: k.id });
      if (!saved.length) throw new ConflictError('Connection changed');
      return { connected: true };
    },
  });
  api.post('/wearables/:id/google/sync', {
    config: route,
    schema: { params },
    handler: async (req) => {
      const { id } = req.params,
        { connection, birth } = await owner(req.user!, id);
      const [cred] = await db.select().from(k).where(eq(k.connectionId, id));
      if (!cred?.refreshCipher) throw new ConflictError('Connect Google Health first');
      const tokens = await googleTokens(env, {
        grant_type: 'refresh_token',
        refresh_token: unseal(env.WEARABLE_TOKEN_KEY!, id, cred.refreshCipher),
      });
      const today = istToday(),
        base = new Date(today + 'T00:00:00Z'),
        { days } = wearableSettings.parse(await config.get('wearables.analysis'));
      const cutoff = await retentionCutoff(config, today);
      const from = [
        cutoff,
        cred.refreshDue ? cutoff : isoDate(addDays(base, -days)),
        birth.replace(/^\d{4}/, (y) => String(Number(y) + 18)),
      ]
        .sort()
        .at(-1)!;
      const points = await googleDays(
        tokens.access_token,
        connection.metrics,
        from,
        isoDate(addDays(base, 1)),
      );
      const filter = await subjectFilter(app.services, req.user!, 'wearables.self');
      return db.transaction(async (tx) => {
        const [bound] = await tx
          .select({ id: c.id })
          .from(c)
          .innerJoin(a, eq(a.id, c.athleteId))
          .where(and(eq(c.id, id), filter))
          .for('update');
        if (!bound) throw new ForbiddenError();
        const updated = await tx
          .update(k)
          .set({
            refreshDue: sql`case when ${k.refreshDue} is not distinct from ${cred.refreshDue?.toISOString() ?? null}::timestamptz then null else ${k.refreshDue} end`,
            generation: cred.generation + 1,
            refreshCipher: tokens.refresh_token
              ? seal(env.WEARABLE_TOKEN_KEY!, id, tokens.refresh_token)
              : cred.refreshCipher,
          })
          .where(and(eq(k.id, cred.id), eq(k.generation, cred.generation)))
          .returning({ id: k.id });
        if (!updated.length) throw new ConflictError('Concurrent sync completed. Retry.');
        return reconcileDays(tx, connection, points, from, today);
      });
    },
  });
}
