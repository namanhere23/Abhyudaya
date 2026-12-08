import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { eq } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { ConflictError, ValidationError } from '../lib/errors';
import { API_PREFIX } from './security';

const IDEMPOTENCY_TTL_MS = 24 * 3_600_000; // PRD §16.4: retries within a day replay the first response
const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const routeKey = (req: FastifyRequest) => `${req.method} ${req.url.split('?')[0]}`;

/**
 * Cross-cutting request behaviour: idempotency keys on POST, weak ETags on GET, and automatic audit
 * events for every successful write and every sensitive read.
 */
export const requestHooksPlugin = fp(async (app: FastifyInstance) => {
  const { db, audit } = app.services;

  /* ----------------------------- idempotency ----------------------------- */
  app.addHook('preHandler', async (req, reply) => {
    if (req.method !== 'POST' || req.routeOptions.config.idempotency === false) return;
    const header = req.headers['idempotency-key'];
    if (!header) return;
    const value = Array.isArray(header) ? header[0]! : header;
    if (value.length < 8 || value.length > 200)
      throw new ValidationError('Idempotency-Key must be 8–200 characters');
    const key = `${req.user?.userId ?? 'anonymous'}:${value}`;
    const [hit] = await db.select().from(s.idempotencyKeys).where(eq(s.idempotencyKeys.key, key));
    if (hit && Date.now() - hit.createdAt.getTime() < IDEMPOTENCY_TTL_MS) {
      if (`${hit.method} ${hit.path}` !== routeKey(req))
        throw new ConflictError('This Idempotency-Key was already used for a different request');
      return reply.code(hit.statusCode).header('idempotent-replay', 'true').send(hit.response);
    }
    if (hit) await db.delete(s.idempotencyKeys).where(eq(s.idempotencyKeys.key, key));
    req.idempotencyKey = key;
  });

  app.addHook('onSend', async (req, reply, payload) => {
    if (req.idempotencyKey && reply.statusCode < 500 && reply.getHeader('idempotent-replay') !== 'true') {
      let response: unknown = null;
      if (typeof payload === 'string' && payload.length) {
        try {
          response = JSON.parse(payload);
        } catch {
          response = payload;
        }
      }
      await db
        .insert(s.idempotencyKeys)
        .values({
          key: req.idempotencyKey,
          userId: req.user?.userId ?? null,
          method: req.method,
          path: req.url.split('?')[0]!,
          statusCode: reply.statusCode,
          response,
        })
        .onConflictDoNothing();
    }
    return payload;
  });

  /* -------------------------------- ETags -------------------------------- */
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.method !== 'GET' || reply.statusCode !== 200 || !req.url.startsWith(API_PREFIX)) return payload;
    if (typeof payload !== 'string' && !Buffer.isBuffer(payload)) return payload;
    if (reply.getHeader('cache-control') === 'private, no-store') return payload;
    const etag = `W/"${createHash('sha1').update(payload).digest('base64url')}"`;
    reply.header('etag', etag);
    reply.header('cache-control', 'private, no-cache');
    const inm = req.headers['if-none-match'];
    if (
      inm &&
      inm
        .split(',')
        .map((t) => t.trim())
        .includes(etag)
    ) {
      reply.code(304);
      return '';
    }
    return payload;
  });

  /* -------------------------------- audit -------------------------------- */
  app.addHook('onResponse', async (req, reply) => {
    const cfg = req.routeOptions.config?.audit;
    if (cfg === false || !req.url.startsWith(API_PREFIX) || reply.statusCode >= 400) return;
    const write = MUTATING.has(req.method);
    if (!write && !(cfg && cfg.sensitive)) return;
    if (reply.getHeader('idempotent-replay') === 'true') return;
    const route = req.routeOptions.url ?? req.url;
    const params = (req.params ?? {}) as Record<string, string>;
    try {
      await audit.append({
        actorUserId: req.user?.userId ?? null,
        actorRole: req.user?.role ?? null,
        action: (cfg && cfg.action) || `${req.method} ${route.replace(API_PREFIX, '')}`,
        objectType: (cfg && cfg.object) || route.replace(API_PREFIX, '').split('/')[1] || 'api',
        objectId: req.auditContext?.objectId ?? params.id ?? null,
        deviceId: req.user?.deviceId ?? null,
        ip: req.ip,
        details: { status: reply.statusCode, ...(req.auditContext?.details ?? {}) },
        isDemo: req.user?.demo ?? false,
      });
    } catch (err) {
      req.log.error({ err }, 'failed to write audit event');
    }
  });
});
