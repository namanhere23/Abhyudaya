import type { FastifyInstance, FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';
import { UnauthorizedError } from '../lib/errors';
import { AUTHENTICATED, PUBLIC } from '../policy/types';

export const API_PREFIX = '/api/v1';

/**
 * Authentication (bearer JWT) and authorisation enforcement. Every /api/v1 route must declare
 * `config.permission`; registering one without it fails at startup (PRD §20, AGENTS.md §3).
 */
export const securityPlugin = fp(async (app: FastifyInstance) => {
  app.decorateRequest('user', null);
  app.decorateRequest('grantRule', null);
  app.decorateRequest('auditContext', null as unknown as FastifyRequest['auditContext']); // set per request in onRequest
  app.decorateRequest('idempotencyKey', null);

  const inventory: FastifyInstance['routeInventory'] = [];
  app.decorate('routeInventory', inventory);
  app.addHook('onRoute', (route) => {
    if (!route.url.startsWith(API_PREFIX)) return;
    const permission = route.config?.permission;
    if (!permission)
      throw new Error(`Route ${String(route.method)} ${route.url} must declare config.permission`);
    for (const method of [route.method].flat())
      if (method !== 'HEAD') inventory.push({ method, url: route.url, permission });
  });

  // Security headers on every response (P20-T05). The API only returns data, so its pages may not be
  // framed, sniffed or given a referrer; the interactive docs under /docs keep their own scripts.
  app.addHook('onSend', async (req, reply) => {
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'no-referrer');
    if (req.url.startsWith(API_PREFIX)) {
      reply.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'");
      if (!reply.getHeader('cache-control')) reply.header('cache-control', 'no-store');
    }
    if (app.services.env.NODE_ENV === 'production')
      reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
  });

  app.addHook('onRequest', async (req) => {
    req.auditContext = {};
    if(req.routeOptions.config.googleWebhook === true && req.routeOptions.config.permission === PUBLIC) return;
    const header = req.headers.authorization;
    if (!header) return;
    const [scheme, token] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) throw new UnauthorizedError('Use a Bearer token');
    req.user = await app.services.tokens.verify(token);
  });

  // preValidation: an unauthorised caller gets 401/403 before any input validation feedback.
  app.addHook('preValidation', async (req) => {
    const permission = req.routeOptions.config?.permission;
    if (!permission || permission === PUBLIC) return;
    if (!req.user) throw new UnauthorizedError();
    if (permission === AUTHENTICATED) return;
    // 'a|b': any one of the capabilities grants access (the first that the role holds).
    for (const cap of permission.split('|').slice(0, -1)) {
      const rule = await app.services.policy.ruleFor(req.user.role, cap);
      if (rule) {
        req.grantRule = rule;
        return;
      }
    }
    req.grantRule = await app.services.policy.require(req.user, permission.split('|').at(-1)!);
  });
});
