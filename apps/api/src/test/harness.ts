import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { and, eq, type SQL } from 'drizzle-orm';
import type { Role } from '@khel/core';
import { schema as s, type DbHandle } from '@khel/db';
import { createTestDb } from '@khel/db/testing';
import { MemorySmsAdapter, type Adapters } from '../adapters';
import { buildApp } from '../app';
import { loadEnv, type Env } from '../env';

export interface Harness {
  app: FastifyInstance;
  handle: DbHandle;
  sms: MemorySmsAdapter;
  env: Env;
  close(): Promise<void>;
  /** Bearer token for the first demo position with this role (optionally filtered). */
  tokenFor(
    role: Role,
    where?: SQL,
  ): Promise<{ token: string; positionId: string; userId: string; scopeId: string | null }>;
  /** Token for a specific position id. */
  tokenForPosition(positionId: string): Promise<string>;
  inject(
    method: string,
    url: string,
    opts?: { token?: string; body?: unknown; headers?: Record<string, string> },
  ): Promise<LightMyRequestResponse>;
}

export const TEST_SECRET = 'test-secret-for-khel-pragati-api-0123456789';

export async function createHarness(
  opts: {
    demoMode?: boolean;
    demoToday?: string;
    env?: Record<string, string>;
    modules?: ((app: FastifyInstance) => Promise<void>)[];
    /** Replace adapters other than SMS (e.g. a deterministic sheet extractor). */
    adapters?: Omit<Partial<Adapters>, 'sms'>;
  } = {},
): Promise<Harness> {
  const handle = await createTestDb({ demo: opts.demoToday ? {today: opts.demoToday} : true });
  const sms = new MemorySmsAdapter();
  const env = loadEnv({
    NODE_ENV: 'test',
    JWT_SECRET: TEST_SECRET,
    DEMO_MODE: String(opts.demoMode ?? true),
    LOG_LEVEL: 'silent',
    RATE_LIMIT_MAX: '100000',
    ...opts.env,
  });
  const app = await buildApp({
    db: handle.db,
    env,
    adapters: { sms, ...opts.adapters },
    modules: opts.modules,
  });
  await app.ready();

  const tokenForPosition = async (positionId: string) => {
    const [pos] = await handle.db.select().from(s.positions).where(eq(s.positions.id, positionId));
    const [user] = await handle.db.select().from(s.users).where(eq(s.users.id, pos!.holderUserId!));
    const res = await app.services.auth.startSession(user!, pos!.id, null, { ip: '127.0.0.1' }, 'test');
    return res.accessToken;
  };

  return {
    app,
    handle,
    sms,
    env,
    close: async () => {
      await app.close();
      await handle.close();
    },
    tokenForPosition,
    async tokenFor(role, where) {
      const [pos] = await handle.db
        .select()
        .from(s.positions)
        .where(and(eq(s.positions.role, role), where))
        .orderBy(s.positions.title)
        .limit(1);
      if (!pos) throw new Error(`No position with role ${role}`);
      return {
        token: await tokenForPosition(pos.id),
        positionId: pos.id,
        userId: pos.holderUserId!,
        scopeId: pos.scopeId,
      };
    },
    inject(method, url, o = {}) {
      return app.inject({
        method: method as 'GET',
        url,
        payload: o.body as Record<string, unknown> | undefined,
        headers: { ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...o.headers },
      });
    },
  };
}
