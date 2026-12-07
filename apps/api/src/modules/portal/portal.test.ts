import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let athlete: { token: string; userId: string };
let athleteId: string;
let guardian: { token: string; userId: string };
let otherId: string;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const call = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });

beforeAll(async () => {
  h = await createHarness();
  athlete = await h.tokenFor('athlete');
  [{ id: athleteId }] = (await rows<{ id: string }>(
    sql`select id from athletes where user_id = ${athlete.userId}`,
  )) as [{ id: string }];
  guardian = await h.tokenFor(
    'guardian',
    sql`holder_user_id in (select g.user_id from guardians g where g.athlete_id = ${athleteId})`,
  );
  [{ id: otherId }] = (await rows<{ id: string }>(sql`
    select id from athletes where id <> ${athleteId} and status = 'active'
      and id not in (select athlete_id from guardians where user_id = ${guardian.userId})
    order by human_id limit 1`)) as [{ id: string }];
}, 240_000);
afterAll(() => h?.close());

describe('athlete and guardian portal (P19-T01, T02)', () => {
  it('lists only yourself for an athlete and only linked children for a guardian', async () => {
    const own = await call('GET', '/portal/athletes', athlete.token);
    expect(own.statusCode, own.body).toBe(200);
    expect(own.json().map((a: { id: string }) => a.id)).toEqual([athleteId]);

    const children = (await call('GET', '/portal/athletes', guardian.token)).json() as { id: string }[];
    const linked = await rows<{ id: string }>(
      sql`select athlete_id id from guardians where user_id = ${guardian.userId} and deleted_at is null`,
    );
    expect(children.map((c) => c.id).sort()).toEqual([...new Set(linked.map((l) => l.id))].sort());
    expect(children.map((c) => c.id)).toContain(athleteId);

    for (const token of [athlete.token, guardian.token])
      expect([403, 404]).toContain((await call('GET', `/portal/athletes/${otherId}`, token)).statusCode);
    const coach = await h.tokenFor('coach');
    expect((await call('GET', `/portal/athletes/${athleteId}`, coach.token)).statusCode).toBe(403);
  });

  it("shows status, metrics, goals, what is coming up and achievements, and no other athlete's name", async () => {
    // A state record held by someone else, so the holder-name rule is exercised.
    const insights = (
      await call('GET', `/gamification/athletes/${athleteId}/insights`, athlete.token)
    ).json();
    const test = insights.tests[0] as { testCode: string; best: { value: number } };
    expect(test).toBeTruthy();
    const [holder] = await rows<{ name: string }>(
      sql`select name_en name from athletes where id = ${otherId}`,
    );
    await h.handle.db.execute(sql`
      insert into records (id, scope_level, test_code, age_category, sex, value, unit, holder_name, holder_athlete_id, set_on, source)
      select gen_random_uuid(), 'state', ${test.testCode}, c.age_category, ${insights.sex}, ${test.best.value}::float8 * 3, 'x',
        ${holder!.name}, ${otherId}, '2026-01-01', 'test'
      from (select ${insights.ageCategory}::text age_category) c`);

    const res = await call('GET', `/portal/athletes/${athleteId}`, athlete.token);
    expect(res.statusCode, res.body).toBe(200);
    const v = res.json();
    expect(v.athlete.id).toBe(athleteId);
    expect(Array.isArray(v.metrics)).toBe(true);
    expect(v.wellness).toHaveProperty('enabled');
    expect(v.withdrawalEffectHours).toBeGreaterThan(0);
    expect(v.contact?.name).toBeTruthy();
    const records = (v.gamification?.records ?? []) as { held: boolean; holderName: string | null }[];
    expect(records.some((r) => !r.held)).toBe(true);
    for (const r of records) if (!r.held) expect(r.holderName).toBeNull();

    // Scan the whole response for any other athlete's name, in full or as shown on boards ("Asha K.").
    const staff = new Set<string>(
      [
        v.athlete.coach?.nameEn,
        v.contact?.head?.name,
        ...v.summaries.map((n: { approvedBy: { name: string } | null }) => n.approvedBy?.name),
      ].filter(Boolean),
    );
    const others = await rows<{ name: string }>(
      sql`select name_en name from athletes where id <> ${athleteId} and name_en <> (select name_en from athletes where id = ${athleteId})`,
    );
    const text = JSON.stringify(v);
    const leaked = others
      .map((o) => o.name)
      .filter((n) => !staff.has(n))
      .flatMap((n) => {
        const [first, ...rest] = n.split(' ');
        return [n, rest.length ? `${first} ${rest.at(-1)![0]}.` : null];
      })
      .filter((n): n is string => !!n && text.includes(n));
    expect(leaked).toEqual([]);

    const forGuardian = await call('GET', `/portal/athletes/${athleteId}`, guardian.token);
    expect(forGuardian.statusCode).toBe(200);
    expect(forGuardian.json().athlete.id).toBe(athleteId);
  });

  it('withdraws consent at once, confirms it to the guardian and tells the institution head', async () => {
    const [before] = await rows<{ purposes: string[] }>(
      sql`select consent_purposes purposes from athletes where id = ${athleteId}`,
    );
    const purpose = before!.purposes.find((p) => p !== 'development_monitoring') ?? before!.purposes[0]!;
    const res = await call('POST', `/portal/athletes/${athleteId}/consents/withdraw`, guardian.token, {
      purposes: [purpose],
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().purposes).not.toContain(purpose);
    const [after] = await rows<{ purposes: string[] }>(
      sql`select consent_purposes purposes from athletes where id = ${athleteId}`,
    );
    expect(after!.purposes).not.toContain(purpose);

    const sent = await rows<{ userId: string; template: string }>(sql`
      select user_id "userId", template from notifications
      where template in ('consent_withdrawn', 'consent_withdrawn_staff') and channel = 'in_app'`);
    expect(sent).toContainEqual({ userId: guardian.userId, template: 'consent_withdrawn' });
    expect(sent.some((n) => n.template === 'consent_withdrawn_staff')).toBe(true);
    const [audit] = await rows<{ action: string }>(
      sql`select action from audit_events where object_id = ${athleteId} and action = 'consent.withdraw'`,
    );
    expect(audit).toBeTruthy();

    // Another child's consent stays out of reach.
    expect(
      (
        await call('POST', `/portal/athletes/${otherId}/consents/withdraw`, guardian.token, {
          purposes: [purpose],
        })
      ).statusCode,
    ).toBe(404);
  });
});
