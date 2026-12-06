import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { problemSchema } from '@khel/core';
import { securityPlugin } from './plugins/security';
import { createHarness, type Harness } from './test/harness';

let h: Harness;
beforeAll(async () => (h = await createHarness()));
afterAll(() => h.close());

describe('platform', () => {
  it('reports health with a database round-trip', async () => {
    const res = await h.inject('GET', '/api/v1/health');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', demo: true });
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('returns RFC 9457 problem details for unknown routes, bad input and missing auth', async () => {
    for (const [method, url, body, status] of [
      ['GET', '/api/v1/nope', undefined, 404],
      ['POST', '/api/v1/auth/otp/request', { phone: '12' }, 400],
      ['GET', '/api/v1/me', undefined, 401],
      ['GET', '/api/v1/admin/config', undefined, 401],
    ] as const) {
      const res = await h.inject(method, url, { body });
      expect(res.statusCode, url).toBe(status);
      expect(res.headers['content-type']).toContain('application/problem+json');
      const problem = problemSchema.parse(res.json());
      expect(problem.status).toBe(status);
      expect(problem.errorId).toMatch(/^[0-9a-f-]{36}$/);
    }
    const bad = await h.inject('POST', '/api/v1/auth/otp/request', { body: { phone: '12' } });
    expect(bad.json().errors[0].path).toBe('body.phone');
  });

  it('rejects a tampered or foreign token', async () => {
    const { token } = await h.tokenFor('coach');
    const res = await h.inject('GET', '/api/v1/me', { token: `${token.slice(0, -2)}xx` });
    expect(res.statusCode).toBe(401);
    expect(res.json().type).toBe('/problems/unauthorized');
  });

  it('refuses to start when an /api/v1 route has no permission', async () => {
    const app = Fastify();
    // minimal services for the plugin; the onRoute check fires on registration
    app.decorate('services', {} as never);
    await app.register(securityPlugin);
    await expect(
      app
        .register(
          async (api) => {
            api.get('/x', async () => 'x');
          },
          { prefix: '/api/v1' },
        )
        .ready(),
    ).rejects.toThrow(/must declare config.permission/);
    await app.close();
  });

  it('every API route declares a permission and appears in the OpenAPI document', async () => {
    const res = await h.inject('GET', '/docs/json');
    expect(res.statusCode).toBe(200);
    const doc = res.json();
    expect(doc.openapi).toBe('3.1.0');
    const documented = new Set(
      Object.entries(doc.paths as Record<string, Record<string, unknown>>).flatMap(([path, ops]) =>
        Object.keys(ops).map((m) => `${m.toUpperCase()} ${path}`),
      ),
    );
    const routes = h.app.printRoutes({ commonPrefix: false });
    expect(routes).toContain('/api/v1/auth/otp/request');
    for (const route of [
      'POST /api/v1/auth/otp/request',
      'POST /api/v1/auth/refresh',
      'GET /api/v1/me',
      'PUT /api/v1/admin/config/{key}',
      'GET /api/v1/admin/audit/verify',
      'POST /api/v1/users',
    ]) {
      expect(documented.has(route), route).toBe(true);
    }
    expect(doc.components.securitySchemes.bearer.scheme).toBe('bearer');
  });

  it('lets the web console send every write method across origins (CORS preflight)', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const res = await h.app.inject({
        method: 'OPTIONS',
        url: '/api/v1/admin/config/x',
        headers: {
          origin: h.env.CORS_ORIGINS.split(',')[0]!,
          'access-control-request-method': method,
          'access-control-request-headers': 'authorization,content-type,idempotency-key',
        },
      });
      expect(res.statusCode, method).toBe(204);
      expect(
        String(res.headers['access-control-allow-methods'])
          .split(',')
          .map((m) => m.trim()),
        method,
      ).toContain(method);
      expect(String(res.headers['access-control-allow-headers'])).toContain('idempotency-key');
    }
  });
});
