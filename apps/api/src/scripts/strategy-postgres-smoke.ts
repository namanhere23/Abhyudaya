/** Run against an empty, disposable loopback PostgreSQL instance. Leaves its verification data intact. */
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { createDb, runMigrations, seedReference, seedDemo, schema as s } from '@khel/db';
import { buildApp } from '../app';
import { loadEnv } from '../env';
import { rowsOf } from '../modules/talent/sql';

const url = new URL(process.env.STRATEGY_TEST_DATABASE_URL ?? 'about:blank');
assert(
  ['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname.startsWith('/strategy_test_'),
  'Select a disposable local strategy_test_ database',
);
const handle = await createDb({ url: url.href });
try {
  const existing = await rowsOf<{ n: number }>(
    handle.db,
    sql`select count(*)::int as n from information_schema.tables where table_schema='public'`,
  );
  assert.equal(existing[0]?.n, 0, 'An empty database is required');
  await runMigrations(handle);
  await seedReference(handle.db);
  await seedDemo(handle.db, { scale: 0.15, attendanceWeeks: 2 });
  const env = loadEnv({
    NODE_ENV: 'test',
    DEMO_MODE: 'true',
    LOG_LEVEL: 'silent',
    JWT_SECRET: randomBytes(32).toString('hex'),
  });
  const app = await buildApp({ db: handle.db, env });
  try {
    const [position] = await handle.db.select().from(s.positions).where(eq(s.positions.role, 'directorate'));
    assert(position?.holderUserId);
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/demo/login',
      payload: { positionId: position.id },
    });
    assert.equal(login.statusCode, 200);
    const headers = { authorization: 'Bearer ' + login.json().accessToken };
    const list = await app.inject({ method: 'GET', url: '/api/v1/strategy/revisions', headers });
    assert.equal(list.statusCode, 200);
    const [base] = list.json();
    const save = () =>
      app.inject({
        method: 'POST',
        url: '/api/v1/strategy/revisions',
        headers,
        payload: { parentId: base.id, objective: base.objective, label: 'PostgreSQL concurrency smoke' },
      });
    const responses = await Promise.all([save(), save()]);
    assert.deepEqual(responses.map((x) => x.statusCode).sort(), [201, 409]);
    const id = responses.find((x) => x.statusCode === 201)!.json().id;
    const report = await app.inject({
      method: 'GET',
      url: '/api/v1/strategy/revisions/' + id + '/baseline',
      headers,
    });
    assert.equal(report.statusCode, 200);
    assert(report.json().report.allocated > 0);
    console.log(
      'PostgreSQL migration, seeded analysis, concurrent revision conflict and evidence replay passed.',
    );
  } finally {
    await app.close();
  }
} finally {
  await handle.close();
}
