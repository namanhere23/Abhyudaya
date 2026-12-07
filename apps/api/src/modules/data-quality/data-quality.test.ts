import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { istToday } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let district: { token: string; scopeId: string };
let otherDistrict: { token: string; scopeId: string | null };
let state: { token: string };
let head: { token: string; userId: string; scopeId: string };
let mine: string[];
let foreign: string;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const inject = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });

/** Inline fixtures: issues in the head's institution and one elsewhere. */
const issue = async (institutionId: string, fp: string, severity = 'high') => {
  const [r] = await rows<{ id: string }>(sql`
    insert into dq_issues (id, kind, severity, institution_id, subject_type, fingerprint, details)
    values (gen_random_uuid(), 'identical_values', ${severity}, ${institutionId}, 'assessment_event', ${fp},
      ${JSON.stringify({ testCode: 'SPRINT_30M', value: 5.1, share: 0.8, n: 10 })}::jsonb)
    returning id`);
  return r!.id;
};

beforeAll(async () => {
  h = await createHarness();
  await h.app.services.analyticsRunner.runAll({ asOf: istToday() });
  const hd = await h.tokenFor('institution_head');
  head = { token: hd.token, userId: hd.userId, scopeId: hd.scopeId! };
  const [x] = await rows<{ districtId: string }>(
    sql`select district_id "districtId" from institutions where id = ${head.scopeId}`,
  );
  const d = await h.tokenFor('district_officer', sql`scope_id = ${x!.districtId}`);
  district = { token: d.token, scopeId: d.scopeId! };
  otherDistrict = await h.tokenFor('district_officer', sql`scope_id <> ${x!.districtId}`);
  state = await h.tokenFor('directorate');
  const [elsewhere] = await rows<{ id: string }>(
    sql`select id from institutions where district_id = ${otherDistrict.scopeId} limit 1`,
  );
  mine = [
    await issue(head.scopeId, 'test:a'),
    await issue(head.scopeId, 'test:b', 'low'),
    await issue(head.scopeId, 'test:c', 'medium'),
    await issue(head.scopeId, 'test:d', 'medium'),
  ];
  foreign = await issue(elsewhere!.id, 'test:e');
}, 240_000);
afterAll(() => h?.close());

type List = { items: { id: string; severity: string; status: string }[]; total: number | null };

describe('data-quality workbench (P17-T05)', () => {
  it('lists only issues in scope, most severe first', async () => {
    const res = await inject('GET', '/data-quality/issues?status=open&limit=200', district.token);
    expect(res.statusCode, res.body).toBe(200);
    const l = res.json() as List;
    const ids = l.items.map((i) => i.id);
    for (const id of mine) expect(ids).toContain(id);
    expect(ids).not.toContain(foreign);
    const rank = { high: 0, medium: 1, low: 2 } as Record<string, number>;
    const order = l.items.map((i) => rank[i.severity]!);
    expect(order).toEqual([...order].sort());
    expect(l.total).toBe(l.items.length);
    const all = (await inject('GET', '/data-quality/issues?limit=200', state.token)).json() as List;
    expect(all.items.map((i) => i.id)).toContain(foreign);
    expect((await inject('GET', '/data-quality/issues', head.token)).statusCode).toBe(403);
  });

  it('verified and dismissed stay closed across reruns; corrected reopens if found again', async () => {
    const act = (id: string, action: string, token = district.token) =>
      inject('POST', `/data-quality/issues/${id}/action`, token, { action, note: 'Checked the sheet' });
    expect((await act(mine[0]!, 'verified')).json()).toMatchObject({
      status: 'dismissed',
      resolution: 'verified',
    });
    expect((await act(mine[1]!, 'corrected')).json()).toMatchObject({ status: 'resolved' });
    expect((await act(mine[1]!, 'dismissed')).statusCode).toBe(422);
    expect((await act(foreign, 'dismissed')).statusCode).toBe(404);
    expect((await act(foreign, 'dismissed', otherDistrict.token)).statusCode).toBe(200);
    expect(
      (
        await inject('POST', `/data-quality/issues/${mine[2]}/action`, district.token, {
          action: 'dismissed',
          note: '',
        })
      ).statusCode,
    ).toBe(400);
    const [r] = await rows<{ note: string; by: string }>(
      sql`select resolution_note note, resolved_by::text "by" from dq_issues where id = ${mine[0]}`,
    );
    expect(r!.note).toBe('Checked the sheet');
    const [audit] = await rows<{ n: number }>(
      sql`select count(*)::int n from audit_events where action = 'dq.action' and object_id = ${mine[0]}`,
    );
    expect(audit!.n).toBe(1);
  });

  it('a retest request keeps the issue open and notifies the institution head', async () => {
    const res = await inject('POST', `/data-quality/issues/${mine[3]}/action`, district.token, {
      action: 'retest_requested',
      note: 'Re-time the 30 m sprint',
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ status: 'open', resolution: 'retest_requested' });
    expect(res.json().notified).toBeGreaterThanOrEqual(1);
    const [n] = await rows<{ title: string; body: string }>(sql`
      select title, body from notifications where user_id = ${head.userId} and template = 'dq_retest'
      order by created_at desc limit 1`);
    expect(n!.body).toContain('Re-time the 30 m sprint');
  });

  it('scores: latest per institution in scope with components and history', async () => {
    const res = await inject('GET', '/data-quality/scores', district.token);
    expect(res.statusCode, res.body).toBe(200);
    const v = res.json() as {
      mean: number | null;
      institutions: { institutionId: string; score: number; history: unknown[]; components: object }[];
    };
    const [n] = await rows<{ n: number }>(sql`
      select count(distinct institution_id)::int n from dq_scores
      where institution_id in (select id from institutions where district_id = ${district.scopeId})`);
    expect(v.institutions).toHaveLength(n!.n);
    expect(n!.n).toBeGreaterThan(0);
    for (const i of v.institutions) {
      expect(i.score).toBeGreaterThanOrEqual(0);
      expect(i.score).toBeLessThanOrEqual(100);
      expect(i.history.length).toBeGreaterThanOrEqual(1);
    }
    const scores = v.institutions.map((i) => i.score);
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
  });
});
