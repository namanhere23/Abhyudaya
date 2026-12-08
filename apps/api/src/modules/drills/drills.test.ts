import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { eq } from 'drizzle-orm';
import { createHarness, type Harness } from '../../test/harness';
import { drillRule, type DrillRule } from '@khel/core/video/drill-rule';
import { compileDrill } from './compiler';
let h: Harness, coach: string, athlete: string, head: string, subjectId: string, starter: DrillRule;
beforeAll(async () => {
  h = await createHarness();
  coach = (await h.tokenFor('coach')).token;
  const user = await h.tokenFor('athlete');
  athlete = user.token;
  const [subject] = await h.handle.db
    .select({ id: s.athletes.id, inst: s.athletes.primaryInstitutionId })
    .from(s.athletes)
    .where(eq(s.athletes.userId, user.userId));
  subjectId = subject!.id;
  head = (await h.tokenFor('institution_head', sql`scope_id=${subject!.inst}`)).token;
  const response = await h.inject('GET', '/api/v1/drills', { token: coach });
  expect(response.statusCode, response.body).toBe(200);
  starter = drillRule.parse(response.json().starter);
}, 240000);
afterAll(() => h?.close());
afterEach(() => vi.unstubAllGlobals());
it('saves a reviewed protocol privately, rejects invalid geometry and enforces capture role', async () => {
  const saved = await h.inject('POST', '/api/v1/drills', {
    token: coach,
    body: { title: 'Test rule', rule: starter },
  });
  expect(saved.statusCode, saved.body).toBe(201);
  expect((await h.inject('GET', '/api/v1/drills', { token: coach })).json().library).toContainEqual(
    expect.objectContaining({ id: saved.json().id }),
  );
  expect((await h.inject('GET', '/api/v1/drills', { token: head })).json().library).toHaveLength(0);
  expect(
    (
      await h.inject('POST', '/api/v1/drills', {
        token: coach,
        body: { title: 'Broken', rule: { ...starter, steps: [] } },
      })
    ).statusCode,
  ).toBe(400);
  expect((await h.inject('GET', '/api/v1/drills', { token: athlete })).statusCode).toBe(403);
});
it('blocks athlete recording after consent is withdrawn', async () => {
  await h.handle.db.execute(
    sql`update athletes set consent_purposes='["video"]'::jsonb where id=${subjectId}`,
  );
  expect(
    (await h.inject('GET', '/api/v1/athletes/' + subjectId + '/drill-access', { token: head })).statusCode,
  ).toBe(200);
  await h.handle.db.execute(sql`update athletes set consent_purposes='[]'::jsonb where id=${subjectId}`);
  expect(
    (await h.inject('GET', '/api/v1/athletes/' + subjectId + '/drill-access', { token: head })).json().code,
  ).toBe('consent_required');
});
it('accepts supported structured replies, preserves clarification, and rejects invalid instructions', async () => {
  const cfg = {
    META_API_KEY: 'fixture',
    META_COACHING_MODEL: 'test',
    ANTHROPIC_MODEL: 'test',
    ANTHROPIC_API_KEY: '',
  };
  const fake = vi.fn();
  vi.stubGlobal('fetch', fake);
  for (const reply of [
    { status: 'ready', title: 'Stage A', rule: starter },
    { status: 'unsupported', message: 'The ball is outside the pose landmarks.' },
    { status: 'clarify', message: 'Which wrist?' },
    { status: 'ready', title: 'Invalid', rule: { ...starter, steps: [] } },
  ]) {
    fake.mockResolvedValueOnce(Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] }));
    const result = await compileDrill(cfg, 'test instruction', 'en');
    expect(result.status).toBe(reply.title === 'Invalid' ? 'unavailable' : reply.status);
  }
});
