import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { istToday } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let athleteId: string;
let otherId: string;
let districtId: string;
let institutionId: string;
let guardian: { token: string; userId: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const call = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });
const sentTo = async (template: string) =>
  (
    await rows<{ userId: string }>(
      sql`select user_id "userId" from notifications where template = ${template} and channel = 'in_app'`,
    )
  ).map((r) => r.userId);

beforeAll(async () => {
  h = await createHarness();
  const athlete = await h.tokenFor('athlete');
  const [a] = await rows<{ id: string; institutionId: string; districtId: string }>(sql`
    select a.id, a.primary_institution_id "institutionId", i.district_id "districtId"
    from athletes a join institutions i on i.id = a.primary_institution_id where a.user_id = ${athlete.userId}`);
  ({ id: athleteId, institutionId, districtId } = a!);
  guardian = await h.tokenFor(
    'guardian',
    sql`holder_user_id in (select g.user_id from guardians g where g.athlete_id = ${athleteId})`,
  );
  [{ id: otherId }] = (await rows<{ id: string }>(sql`
    select id from athletes where id not in (select athlete_id from guardians where user_id = ${guardian.userId})
    order by human_id limit 1`)) as [{ id: string }];
}, 240_000);
afterAll(() => h?.close());

describe('grievances (P19-T04)', () => {
  it('issues an acknowledgement number at once and routes it to the district officer with a deadline', async () => {
    const before = Date.now();
    const res = await call('POST', '/grievances', guardian.token, {
      category: 'data_error',
      description: "My son's date of birth is wrong on his card.",
      athleteId,
    });
    expect(res.statusCode, res.body).toBe(201);
    const g = res.json();
    expect(g.ackNumber).toBe(`GRV-${istToday().replaceAll('-', '')}-0001`);
    expect(g.status).toBe('open');
    const days = (new Date(g.dueAt).getTime() - before) / 86_400_000;
    expect(Math.round(days)).toBe(15);
    expect(g.daysLeft).toBe(15);

    const officer = await h.tokenFor('district_officer', sql`scope_id = ${districtId}`);
    const [row] = await rows<{ handler: string }>(
      sql`select handler_user_id handler from grievances where id = ${g.id}`,
    );
    expect(row!.handler).toBe(officer.userId);
    expect(await sentTo('grievance_received')).toContain(guardian.userId);
    expect(await sentTo('grievance_new')).toContain(officer.userId);

    const second = await call('POST', '/grievances', guardian.token, {
      category: 'privacy',
      description: 'Please explain who can see the photos.',
    });
    expect(second.json().ackNumber).toBe(`GRV-${istToday().replaceAll('-', '')}-0002`);

    expect(
      (
        await call('POST', '/grievances', guardian.token, {
          category: 'not_a_category',
          description: 'Something is wrong here.',
        })
      ).statusCode,
    ).toBe(422);
    expect(
      (
        await call('POST', '/grievances', guardian.token, {
          category: 'data_error',
          description: 'About a child who is not mine.',
          athleteId: otherId,
        })
      ).statusCode,
    ).toBe(404);
  });

  it('shows the handler grievances in scope, the submitter their own, and tells the submitter of the answer', async () => {
    const officer = await h.tokenFor('district_officer', sql`scope_id = ${districtId}`);
    const elsewhere = await h.tokenFor('district_officer', sql`scope_id <> ${districtId}`);
    const mine = (await call('GET', '/grievances', guardian.token)).json() as {
      id: string;
      ackNumber: string;
    }[];
    expect(mine.length).toBe(2);
    const inScope = (await call('GET', '/grievances?status=open', officer.token)).json() as {
      id: string;
      handlerName: string | null;
    }[];
    const target = inScope.find((g) => g.id === mine.find((m) => m.ackNumber.endsWith('0001'))!.id)!;
    expect(target.handlerName).toBeTruthy();
    expect(
      ((await call('GET', '/grievances', elsewhere.token)).json() as { id: string }[]).some(
        (g) => g.id === target.id,
      ),
    ).toBe(false);

    const athlete = await h.tokenFor('athlete');
    expect(
      (await call('POST', `/grievances/${target.id}/resolve`, athlete.token, { resolution: 'Fixed it.' }))
        .statusCode,
    ).toBe(403);
    expect(
      (await call('POST', `/grievances/${target.id}/resolve`, elsewhere.token, { resolution: 'Not mine.' }))
        .statusCode,
    ).toBe(404);
    const done = await call('POST', `/grievances/${target.id}/resolve`, officer.token, {
      resolution: 'The date of birth was corrected from the birth certificate.',
    });
    expect(done.statusCode, done.body).toBe(200);
    expect(done.json()).toMatchObject({ status: 'resolved', daysLeft: null, overdue: false });
    expect(await sentTo('grievance_resolved')).toContain(guardian.userId);
    expect(
      (await call('POST', `/grievances/${target.id}/resolve`, officer.token, { resolution: 'Again, twice.' }))
        .statusCode,
    ).toBe(422);
  });
});

describe('data-principal requests and the consent registry (P19-T03)', () => {
  it('counts down to the deadline for the kind and tells the requester of the outcome', async () => {
    const [deadlines] = await rows<{ value: Record<string, number> }>(
      sql`select value from config_settings where key = 'privacy.dpr_deadline_days'`,
    );
    await h.handle.db.execute(sql`
      update config_settings set value = ${JSON.stringify({ ...deadlines!.value, erasure: 7 })}::jsonb
      where key = 'privacy.dpr_deadline_days'`);
    h.app.services.config.invalidate();

    const filed = await call('POST', '/privacy/requests', guardian.token, {
      kind: 'erasure',
      athleteId,
      details: 'Please delete the old photos from the trial.',
    });
    expect(filed.statusCode, filed.body).toBe(201);
    const d = filed.json();
    expect(d).toMatchObject({ kind: 'erasure', status: 'open', daysLeft: 7, overdue: false });
    expect(d.ref).toHaveLength(8);

    const correction = await call('POST', '/privacy/requests', guardian.token, {
      kind: 'correction',
      athleteId,
      details: 'The surname is spelt wrongly.',
    });
    expect(correction.json().daysLeft).toBe(deadlines!.value.correction);

    const admin = await h.tokenFor('mis_admin');
    expect(await sentTo('dpr_received')).toContain(guardian.userId);
    expect(await sentTo('dpr_new')).toContain(admin.userId);

    const coach = await h.tokenFor('coach');
    expect(
      (
        await call('POST', '/privacy/requests', coach.token, {
          kind: 'access',
          athleteId,
          details: 'Coach asks.',
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await call('POST', '/privacy/requests', guardian.token, {
          kind: 'access',
          athleteId: otherId,
          details: 'Not my child.',
        })
      ).statusCode,
    ).toBe(404);

    const all = (await call('GET', '/privacy/requests?status=open', admin.token)).json() as {
      id: string;
      athlete: { humanId: string } | null;
    }[];
    expect(all.find((x) => x.id === d.id)?.athlete?.humanId).toBeTruthy();
    expect(((await call('GET', '/privacy/requests', guardian.token)).json() as unknown[]).length).toBe(2);

    expect(
      (
        await call('POST', `/privacy/requests/${d.id}/close`, guardian.token, {
          outcome: 'completed',
          response: 'Deleting it myself.',
        })
      ).statusCode,
    ).toBe(403);
    const closed = await call('POST', `/privacy/requests/${d.id}/close`, admin.token, {
      outcome: 'completed',
      response: 'The trial photos were deleted on request.',
    });
    expect(closed.statusCode, closed.body).toBe(200);
    expect(closed.json()).toMatchObject({ status: 'completed', daysLeft: null });
    expect(await sentTo('dpr_completed')).toContain(guardian.userId);
    expect(
      (
        await call('POST', `/privacy/requests/${d.id}/close`, admin.token, {
          outcome: 'refused',
          response: 'Changing my mind.',
        })
      ).statusCode,
    ).toBe(422);
  });

  it('lists consent records in scope only', async () => {
    const head = await h.tokenFor('institution_head', sql`scope_id = ${institutionId}`);
    const res = await call('GET', '/privacy/consents?limit=1000', head.token);
    expect(res.statusCode, res.body).toBe(200);
    const list = res.json() as { athleteId: string }[];
    expect(list.length).toBeGreaterThan(0);
    const outside = await rows<{ id: string }>(sql`
      select c.athlete_id id from consents c join athletes a on a.id = c.athlete_id
      where a.primary_institution_id <> ${institutionId}`);
    const ids = new Set(list.map((c) => c.athleteId));
    expect(outside.some((o) => ids.has(o.id))).toBe(false);
    const auditor = await h.tokenFor('auditor');
    expect((await call('GET', '/privacy/consents', auditor.token)).statusCode).toBe(403);
  });
});
