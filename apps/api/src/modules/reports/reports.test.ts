import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { istToday, lastCompletePeriod, uuidv7 } from '@khel/core';
import { MemoryEmailAdapter } from '../../adapters';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
const email = new MemoryEmailAdapter();
let head: { token: string; scopeId: string; userId: string };
let district: { token: string; scopeId: string };
let otherDistrict: { token: string; scopeId: string | null };
let state: { token: string };
let ids: { athlete: string; foreignAthlete: string; coach: string; foreignInstitution: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const inject = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });
const generate = (token: string, body: Record<string, unknown>) => inject('POST', '/reports', token, body);

beforeAll(async () => {
  h = await createHarness({ adapters: { email } });
  await h.app.services.analyticsRunner.runAll({ asOf: istToday() });
  const hd = await h.tokenFor('institution_head');
  head = { token: hd.token, scopeId: hd.scopeId!, userId: hd.userId };
  const [x] = await rows<{ districtId: string }>(
    sql`select district_id "districtId" from institutions where id = ${head.scopeId}`,
  );
  const d = await h.tokenFor('district_officer', sql`scope_id = ${x!.districtId}`);
  district = { token: d.token, scopeId: d.scopeId! };
  otherDistrict = await h.tokenFor('district_officer', sql`scope_id <> ${x!.districtId}`);
  state = await h.tokenFor('directorate');
  const [a] = await rows<{ id: string }>(
    sql`select athlete_id id from enrolments where institution_id = ${head.scopeId} and status = 'active' limit 1`,
  );
  const [fa] = await rows<{ id: string; inst: string }>(sql`
    select e.athlete_id id, e.institution_id inst from enrolments e join institutions i on i.id = e.institution_id
    where i.district_id = ${otherDistrict.scopeId} and e.status = 'active' limit 1`);
  const [c] = await rows<{ id: string }>(sql`
    select c.id from coaches c join institutions i on i.id = c.primary_institution_id
    where i.district_id = ${district.scopeId} and c.active limit 1`);
  ids = { athlete: a!.id, foreignAthlete: fa!.id, coach: c!.id, foreignInstitution: fa!.inst };
}, 240_000);
afterAll(() => h?.close());

describe('standard reports (P17-T06)', () => {
  it('generates the institution monthly report in under 60 s, watermarked, and lets you download it', async () => {
    const t0 = Date.now();
    const res = await generate(head.token, {
      kind: 'institution_monthly',
      subjectId: head.scopeId,
      lang: 'hi',
    });
    expect(Date.now() - t0).toBeLessThan(60_000);
    expect(res.statusCode, res.body).toBe(201);
    const job = res.json() as { id: string; status: string; period: string };
    expect(job.status).toBe('ready');
    expect(job.period).toBe(lastCompletePeriod('month', istToday()).key);
    const file = await inject('GET', `/reports/${job.id}/file`, head.token);
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-type']).toContain('application/pdf');
    const pdf = file.rawPayload.toString('latin1');
    expect(pdf.startsWith('%PDF-')).toBe(true);
    expect(pdf).toContain(`Abhyudaya export ${job.id} by`);
    expect(pdf).toContain('Restricted: do not share outside the department.');
    const list = (await inject('GET', '/reports', head.token)).json() as {
      id: string;
      subjectName: string;
    }[];
    expect(list[0]).toMatchObject({ id: job.id });
    expect(list[0]!.subjectName).toBeTruthy();
    const [audit] = await rows<{ n: number }>(sql`
      select count(*)::int n from audit_events where action in ('reports.generate', 'reports.download')
        and object_id = ${job.id}`);
    expect(audit!.n).toBe(2);
  }, 90_000);

  it('bounds a coach pack to the selected quarter and excludes subsequent and unshared reviews', async () => {
    const principal = await h.tokenFor('district_officer', sql`scope_id = ${district.scopeId}`);
    const user = {
      ...principal,
      role: 'district_officer' as const,
      scopeLevel: 'district' as const,
      demo: true,
      deviceId: null,
    };
    const idsForTest = [uuidv7(), uuidv7(), uuidv7()];
    const squad = uuidv7();
    const [sport] = await rows<{ id: string }>(sql`select id from sports limit 1`);
    const [metric] = await rows<{ code: string }>(sql`select code from metric_definitions limit 1`);
    try {
      await h.handle.db.execute(sql`insert into squads (id, institution_id, sport_id, name)
        values (${squad}, ${head.scopeId}, ${sport!.id}, 'Archived squad')`);
      await h.handle.db.execute(sql`insert into squad_coaches (id, squad_id, coach_id, valid_from, valid_to)
        values (${uuidv7()}, ${squad}, ${ids.coach}, '2020-01-01', '2020-03-15')`);
      await h.handle.db
        .execute(sql`insert into enrolments (id, squad_id, institution_id, sport_id, athlete_id, status, start_on, end_on, is_primary)
        values (${uuidv7()}, ${squad}, ${head.scopeId}, ${sport!.id}, ${ids.athlete}, 'transferred', '2020-02-01','2020-03-30', false)`);
      for (const [day, value] of [
        ['2020-01-15', 31],
        ['2020-02-01', 64],
        ['2020-03-15', 72],
        ['2020-03-16', 96],
        ['2020-04-01', 99],
      ] as const)
        await h.handle.db
          .execute(sql`insert into metric_scores (id, athlete_id, metric_code, as_of, score, coverage, config_version)
          values (${uuidv7()}, ${ids.athlete}, ${metric!.code}, ${day}, ${value}, 1, 'report-period-test')`);
      for (const [i, date] of ['2020-03-31', '2020-04-01', '2020-03-01'].entries())
        await h.handle.db.execute(sql`insert into coach_summaries
          (id, coach_id, period_end, kind, category, n_athletes, exposure_months, model_version, shared_at)
          values (${idsForTest[i]}, ${ids.coach}, ${date}, 'descriptive', 'insufficient', 1, 1, 'test', ${i === 2 ? null : '2020-04-01'}::timestamptz)`);
      const { doc } = await h.app.services.reports.generate(user, {
        kind: 'coach_review_pack',
        subjectId: ids.coach,
        period: '2020-Q1',
        lang: 'en',
      });
      expect(doc.sections[0]!.table!.rows).toEqual([['Archived squad', expect.any(String), '1']]);
      const metrics = doc.sections[2]!.table!.rows;
      expect(metrics).toHaveLength(1);
      expect(metrics[0]!.slice(1).map(Number)).toEqual([72, 8, 1]);
      expect(doc.sections[3]!.table!.rows.map((r) => r[1])).toEqual(['31-03-2020']);
    } finally {
      await h.handle.db.execute(sql`delete from metric_scores where config_version = 'report-period-test'`);
      await h.handle.db.execute(sql`delete from enrolments where squad_id = ${squad}`);
      await h.handle.db.execute(sql`delete from squads where id = ${squad}`);
      await h.handle.db.execute(
        sql`delete from coach_summaries where id in (${sql.join(
          idsForTest.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`,
      );
    }
  });

  it('the report holds the same figures as the dashboard', async () => {
    const period = lastCompletePeriod('month', istToday());
    const tokenUser = (
      await rows<{ id: string; role: string; scopeLevel: string; scopeId: string }>(sql`
      select id, role, scope_level "scopeLevel", scope_id "scopeId" from positions
      where holder_user_id = ${head.userId} and is_active limit 1`)
    )[0]!;
    const auth = {
      userId: head.userId,
      positionId: tokenUser.id,
      role: tokenUser.role,
      scopeLevel: tokenUser.scopeLevel,
      scopeId: tokenUser.scopeId,
    } as never;
    const out = await h.app.services.reports.generate(auth, {
      kind: 'institution_monthly',
      subjectId: head.scopeId,
      period: period.key,
      lang: 'en',
    });
    const dash = await inject(
      'GET',
      `/dashboards/summary?level=institution&id=${head.scopeId}&period=${period.key}`,
      head.token,
    );
    const active = (dash.json() as { kpis: { code: string; value: number }[] }).kpis.find(
      (k) => k.code === 'athletes_active',
    )!;
    const row = out.doc.sections[0]!.table!.rows.find((r) => r[0]!.startsWith('Active athletes'))!;
    expect(row[1]).toBe(String(active.value));
    expect(out.doc.notes.join(' ')).toContain('Proposed layout');
    expect(out.doc.title).toContain('Institution monthly report · संस्थान मासिक रिपोर्ट');
  }, 90_000);

  it('state, district, athlete and coach reports, each only within scope', async () => {
    const t0 = Date.now();
    const st = await generate(state.token, { kind: 'state_quarterly', period: '2026-Q3' });
    expect(st.statusCode, st.body).toBe(201);
    expect(Date.now() - t0).toBeLessThan(60_000);
    expect((await generate(district.token, { kind: 'state_quarterly' })).statusCode).toBe(403);
    expect(
      (await generate(district.token, { kind: 'district_monthly', subjectId: district.scopeId })).statusCode,
    ).toBe(201);
    expect(
      (await generate(head.token, { kind: 'district_monthly', subjectId: district.scopeId })).statusCode,
    ).toBe(403);
    expect(
      (await generate(head.token, { kind: 'institution_monthly', subjectId: ids.foreignInstitution }))
        .statusCode,
    ).toBe(404);
    expect((await generate(head.token, { kind: 'institution_monthly' })).statusCode).toBe(422);
    expect(
      (await generate(head.token, { kind: 'athlete_progress', subjectId: ids.athlete })).statusCode,
    ).toBe(201);
    expect(
      (await generate(head.token, { kind: 'athlete_progress', subjectId: ids.foreignAthlete })).statusCode,
    ).toBe(404);
    const cr = await generate(district.token, {
      kind: 'coach_review_pack',
      subjectId: ids.coach,
      lang: 'hi',
    });
    expect(cr.statusCode, cr.body).toBe(201);
    expect(
      (await generate(otherDistrict.token, { kind: 'coach_review_pack', subjectId: ids.coach })).statusCode,
    ).toBe(404);
    expect(
      (
        await generate(head.token, {
          kind: 'institution_monthly',
          subjectId: head.scopeId,
          period: '2099-01',
        })
      ).statusCode,
    ).toBe(422);
    const coach = await h.tokenFor('coach');
    expect(
      (await generate(coach.token, { kind: 'athlete_progress', subjectId: ids.athlete })).statusCode,
    ).toBe(403);
  }, 120_000);

  it('a report about something outside your scope cannot be downloaded', async () => {
    const res = await generate(head.token, { kind: 'institution_monthly', subjectId: head.scopeId });
    const id = (res.json() as { id: string }).id;
    expect((await inject('GET', `/reports/${id}/file`, otherDistrict.token)).statusCode).toBe(404);
    expect((await inject('GET', `/reports/${id}/file`, district.token)).statusCode).toBe(200);
  }, 90_000);
});

describe('schedules and email delivery', () => {
  it('runs each schedule once per period after it ends, as its creator, and emails the PDF', async () => {
    const bad = await inject('POST', '/report-schedules', district.token, {
      kind: 'athlete_progress',
      subjectId: ids.athlete,
      recipients: ['a@example.org'],
    });
    expect(bad.statusCode).toBe(422);
    expect(
      (
        await inject('POST', '/report-schedules', district.token, {
          kind: 'district_monthly',
          subjectId: district.scopeId,
          recipients: ['not-an-email'],
        })
      ).statusCode,
    ).toBe(400);
    const res = await inject('POST', '/report-schedules', district.token, {
      kind: 'district_monthly',
      subjectId: district.scopeId,
      lang: 'hi',
      recipients: ['Officer@Example.org', 'officer@example.org', 'dso@example.org'],
    });
    expect(res.statusCode, res.body).toBe(201);
    const list = (await inject('GET', '/report-schedules', district.token)).json() as {
      recipients: string[];
    }[];
    expect(list[0]!.recipients).toEqual(['officer@example.org', 'dso@example.org']);
    const today = istToday();
    const early = await h.app.services.reports.tick(new Date(`${today}T00:00:00Z`)); // 05:30 IST
    expect(early.generated).toBe(0);
    const at = new Date(`${today}T03:00:00Z`); // 08:30 IST
    const first = await h.app.services.reports.tick(at);
    expect(first).toMatchObject({ generated: 1, emailed: 1, failed: 0 });
    const mail = email.sent.at(-1)!;
    expect(mail.to).toEqual(['officer@example.org', 'dso@example.org']);
    expect(mail.subject).toContain('ज़िला मासिक सारांश');
    expect(mail.subject).toContain(lastCompletePeriod('month', today).key);
    expect(Buffer.from(mail.attachments[0]!.bytes).subarray(0, 5).toString()).toBe('%PDF-');
    expect((await h.app.services.reports.tick(at)).generated).toBe(0);
    const jobs = (await inject('GET', '/reports', district.token)).json() as { scheduled: boolean }[];
    expect(jobs.some((j) => j.scheduled)).toBe(true);
    const id = (res.json() as { id: string }).id;
    expect((await inject('DELETE', `/report-schedules/${id}`, otherDistrict.token)).statusCode).toBe(404);
    expect((await inject('DELETE', `/report-schedules/${id}`, district.token)).statusCode).toBe(200);
    expect((await inject('GET', '/report-schedules', district.token)).json()).toEqual([]);
  }, 120_000);
});
