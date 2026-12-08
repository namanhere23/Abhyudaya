import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { addDays, isoDate, istToday, uuidv7 } from '@khel/core';
import { MemoryPushAdapter, MemoryWhatsAppAdapter } from '../../adapters';
import { createHarness, type Harness } from '../../test/harness';
import type { Candidate } from './candidates';

let h: Harness;
const push = new MemoryPushAdapter();
const whatsapp = new MemoryWhatsAppAdapter();
let coach: string;
let coachUser: string;
let outsider: string;
let district: string;
let admin: string;
let asha: { id: string; institutionId: string; districtId: string };
/** A squad-mate with no results from today on, so "recovered" has no follow-up result yet. */
let ravi: { id: string; institutionId: string; districtId: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const ist = (s: string) => new Date(`${s}+05:30`);
const today = () => istToday();

const candidate = (a: typeof asha, over: Partial<Candidate> = {}): Candidate => ({
  subjectType: 'athlete',
  subjectId: a.id,
  athleteId: a.id,
  institutionId: a.institutionId,
  districtId: a.districtId,
  hit: { reason: 'absence_streak', params: { streak: 3, percent: 50 }, evidence: { streak: 3 } },
  ...over,
});
const raise = async (type: string, c: Candidate, now = new Date()) => {
  const engine = h.app.services.alerts;
  const rule = await engine.rule(type);
  return h.handle.db.transaction((tx) => engine.raise(tx, rule, c, now));
};
const caseRow = async (id: string) =>
  (
    await rows<{
      state: string;
      owner_user_id: string;
      owner_role: string;
      escalation_level: number;
      version: number;
      outcome_code: string | null;
    }>(
      sql`select state, owner_user_id, owner_role, escalation_level, version, outcome_code from cases where id = ${id}`,
    )
  )[0]!;

beforeAll(async () => {
  h = await createHarness({ adapters: { push, whatsapp } });
  const [a] = await rows<typeof asha>(sql`
    select a.id, a.primary_institution_id "institutionId", i.district_id "districtId"
    from athletes a join institutions i on i.id = a.primary_institution_id where a.name_en = 'Asha Verma'`);
  asha = a!;
  const [c] = await rows<{ positionId: string; userId: string; squadId: string }>(sql`
    select p.id "positionId", p.holder_user_id "userId", sc.squad_id "squadId" from enrolments e
    join squad_coaches sc on sc.squad_id = e.squad_id and sc.deleted_at is null
      and sc.valid_from <= current_date and (sc.valid_to is null or sc.valid_to >= current_date)
    join coaches c on c.id = sc.coach_id
    join positions p on p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active
    where e.athlete_id = ${asha.id} and e.status = 'active'
    order by (sc.role = 'head') desc limit 1`);
  coach = await h.tokenForPosition(c!.positionId);
  coachUser = c!.userId;
  const [r] = await rows<typeof ravi>(sql`
    select a.id, a.primary_institution_id "institutionId", i.district_id "districtId"
    from enrolments e join athletes a on a.id = e.athlete_id join institutions i on i.id = a.primary_institution_id
    where e.squad_id = ${c!.squadId} and e.status = 'active' and a.id <> ${asha.id} and a.status = 'active'
      and not exists (select 1 from results x where x.athlete_id = a.id and x.measured_on >= current_date - 1)
    limit 1`);
  ravi = r!;
  const [o] = await rows<{ positionId: string }>(sql`
    select p.id "positionId" from positions p join coaches c on c.user_id = p.holder_user_id
    where p.role = 'coach' and p.is_active and p.holder_user_id <> ${coachUser}
      and p.scope_id <> ${asha.institutionId} limit 1`);
  outsider = await h.tokenForPosition(o!.positionId);
  district = (await h.tokenFor('district_officer', sql`scope_id = ${asha.districtId}`)).token;
  admin = (await h.tokenFor('mis_admin')).token;
}, 120_000);
afterAll(() => h?.close());

describe('raising alerts', () => {
  it("routes a new case to the athlete's coach, notifies them and attaches repeats to the open case", async () => {
    const id = await raise('absence', candidate(asha));
    expect(id).toBeTruthy();
    const row = await caseRow(id!);
    expect(row).toMatchObject({ state: 'new', owner_user_id: coachUser, owner_role: 'coach' });
    const [alert] = await rows<{ reason_en: string; reason_hi: string; rule_version: number }>(
      sql`select a.reason_en, a.reason_hi, a.rule_version from alerts a join cases c on c.alert_id = a.id where c.id = ${id}`,
    );
    expect(alert!.reason_en).toBe('Absent from 3 sessions in a row without a reason.');
    expect(alert!.reason_hi).toContain('3');

    // The same condition again: no second case, the repeat is kept as a suppressed alert.
    expect(await raise('absence', candidate(asha))).toBeNull();
    const list = (await h.inject('GET', '/api/v1/cases?mine=true', { token: coach })).json() as {
      id: string;
      repeats: number;
    }[];
    expect(list.find((x) => x.id === id)?.repeats).toBe(1);
    await expect(
      h.handle.db
        .execute(sql`insert into cases (alert_id, type, subject_type, subject_id, severity, owner_role, deadline_at)
        values (${uuidv7()}, 'absence', 'athlete', ${asha.id}, 'medium', 'coach', now())`),
    ).rejects.toThrow();

    const inbox = (await h.inject('GET', '/api/v1/notifications', { token: coach })).json();
    const note = inbox.items.find((n: { link: string }) => n.link === `/alerts/${id}`);
    expect(note.title).toBe('New case: Absence streak or attendance drop');
    expect(inbox.unread).toBeGreaterThan(0);
    expect(
      (await h.inject('POST', '/api/v1/notifications/read-all', { token: coach })).json().updated,
    ).toBeGreaterThan(0);
  });

  it('routes institution rules to the district officer of its district', async () => {
    const id = await raise(
      'data_quality',
      candidate(asha, {
        subjectType: 'institution',
        subjectId: asha.institutionId,
        athleteId: null,
        hit: { reason: 'dq_score', params: { score: 61, min: 70 }, evidence: { score: 61 } },
      }),
    );
    const [owner] = await rows<{ role: string; scope_id: string }>(
      sql`select p.role, p.scope_id from cases c join positions p on p.id = c.owner_position_id where c.id = ${id}`,
    );
    expect(owner).toEqual({ role: 'district_officer', scope_id: asha.districtId });
  });

  it('opens a case for an injury past its expected return, once', async () => {
    const [inj] = await rows<{ id: string }>(sql`
      insert into injuries (id, athlete_id, occurred_on, body_area, type, training_impact, expected_return_on)
      values (${uuidv7()}, ${asha.id}, ${isoDate(addDays(today(), -30))}, 'ankle', 'sprain', 'none', ${isoDate(addDays(today(), -10))})
      returning id`);
    const engine = h.app.services.alerts;
    const first = await engine.evaluate({ types: ['injury_overdue'] });
    expect(first.types.injury_overdue!.opened).toBeGreaterThanOrEqual(1);
    const [c] = await rows<{ id: string }>(
      sql`select id from cases where subject_id = ${inj!.id} and type = 'injury_overdue'`,
    );
    expect(c).toBeTruthy();
    const again = await engine.evaluate({ types: ['injury_overdue'] });
    expect(again.types.injury_overdue!.opened).toBe(0);
    expect(again.types.injury_overdue!.suppressed).toBe(again.types.injury_overdue!.candidates);
  });
});

describe('case workflow', () => {
  let id: string;
  const move = (token: string, body: Record<string, unknown>) =>
    h.inject('POST', `/api/v1/cases/${id}/transition`, { token, body });

  beforeAll(async () => {
    id = (await raise('absence', candidate(ravi)))!;
  });

  it('is visible to the owner and to supervisors in scope, not to other coaches', async () => {
    expect((await h.inject('GET', `/api/v1/cases/${id}`, { token: coach })).statusCode).toBe(200);
    expect((await h.inject('GET', `/api/v1/cases/${id}`, { token: district })).statusCode).toBe(200);
    expect((await h.inject('GET', `/api/v1/cases/${id}`, { token: outsider })).statusCode).toBe(404);
  });

  it('follows its steps, refuses illegal ones and needs a follow-up result for "recovered"', async () => {
    expect((await move(coach, { to: 'follow_up_due', version: 1 })).json().code).toBe('illegal_transition');
    expect((await move(coach, { to: 'dismissed', version: 1 })).json().code).toBe('dismiss_reason_required');
    const ack = await move(coach, { to: 'acknowledged', version: 1, note: 'Spoke to the family' });
    expect(ack.json()).toMatchObject({ state: 'acknowledged', version: 2 });
    expect((await move(coach, { to: 'action_planned', version: 1 })).statusCode).toBe(412);

    const plan = await h.inject('POST', `/api/v1/cases/${id}/interventions`, {
      token: coach,
      body: { typeCode: 'extra_coaching', dueOn: today(), followUpOn: today(), notes: 'Two extra sessions' },
    });
    expect(plan.statusCode).toBe(201);
    expect((await caseRow(id)).state).toBe('action_planned');

    // The follow-up date has come: the escalation job moves the case to "Follow-up due" and tells the owner.
    const job = await h.app.services.escalation.run(new Date());
    expect(job.followUps).toBeGreaterThanOrEqual(1);
    const detail = (await h.inject('GET', `/api/v1/cases/${id}`, { token: coach })).json();
    expect(detail.state).toBe('follow_up_due');
    expect(detail.interventions).toHaveLength(1);
    expect(
      detail.events.map((e: { kind: string; toState: string | null }) => `${e.kind}:${e.toState}`),
    ).toEqual([
      'opened:new',
      'transition:acknowledged',
      'intervention:null',
      'transition:action_planned',
      'transition:follow_up_due',
    ]);
    expect(detail.hasFollowUpResult).toBe(false);

    const recovered = await move(coach, {
      to: 'resolved',
      outcomeCode: 'recovered',
      version: detail.version,
    });
    expect(recovered.json().code).toBe('follow_up_required');
    expect(
      (await move(coach, { to: 'resolved', outcomeCode: 'nonsense', version: detail.version })).json().code,
    ).toBe('unknown_code');
    const done = await move(coach, { to: 'resolved', outcomeCode: 'improved', version: detail.version });
    expect(done.json()).toMatchObject({ state: 'resolved' });

    // Closed: the same condition later opens a fresh case.
    expect(await raise('absence', candidate(ravi))).not.toBe(id);
  });

  it('records usefulness and shows precision per type to administrators', async () => {
    const bad = await h.inject('POST', `/api/v1/cases/${id}/usefulness`, {
      token: coach,
      body: { rating: 'not_useful' },
    });
    expect(bad.statusCode).toBe(400);
    const ok = await h.inject('POST', `/api/v1/cases/${id}/usefulness`, {
      token: coach,
      body: { rating: 'useful' },
    });
    expect(ok.statusCode).toBe(200);
    const rules = (await h.inject('GET', '/api/v1/alert-rules', { token: admin })).json();
    expect(rules.find((r: { type: string }) => r.type === 'absence')).toMatchObject({
      useful: 1,
      precision: 1,
    });
    expect((await h.inject('GET', '/api/v1/alert-rules', { token: coach })).statusCode).toBe(403);
  });
});

describe('snooze and escalation', () => {
  it('limits a snooze to 30 days and holds escalation while snoozed', async () => {
    const id = (await raise(
      'bmi_concern',
      candidate(asha, { hit: { reason: 'bmi_low', params: { bmi: 14, z: -2.4 }, evidence: {} } }),
    ))!;
    const snooze = (until: string, reasonCode = 'exams') =>
      h.inject('POST', `/api/v1/cases/${id}/snooze`, {
        token: coach,
        body: { until, reasonCode, version: 1 },
      });
    expect((await snooze(isoDate(addDays(today(), 45)))).json().code).toBe('snooze_too_long');
    expect((await snooze(isoDate(addDays(today(), 10)), 'holiday')).json().code).toBe('unknown_code');
    expect((await snooze(isoDate(addDays(today(), 10)))).statusCode).toBe(200);
    await h.handle.db.execute(sql`update cases set deadline_at = now() - interval '1 hour' where id = ${id}`);
    await h.app.services.escalation.run(new Date());
    expect((await caseRow(id)).owner_role).toBe('coach');
  });

  it('climbs one level past the deadline and tells both owners; at the top it renews the deadline', async () => {
    const id = (await raise(
      'declining',
      candidate(asha, { hit: { reason: 'declining', params: { cycleEnd: '2026-11-30' }, evidence: {} } }),
    ))!;
    await h.handle.db.execute(sql`update cases set deadline_at = now() - interval '1 hour' where id = ${id}`);
    const out = await h.app.services.escalation.run(new Date());
    expect(out.escalated).toBeGreaterThanOrEqual(1);
    const row = await caseRow(id);
    expect(row.owner_role).not.toBe('coach');
    expect(row.escalation_level).toBe(1);
    const notes = await rows<{ user_id: string; template: string }>(
      sql`select user_id, template from notifications where link = ${`/alerts/${id}`} and channel = 'in_app'`,
    );
    expect(notes).toEqual(
      expect.arrayContaining([
        { user_id: row.owner_user_id, template: 'case_escalated' },
        { user_id: coachUser, template: 'case_escalated_from' },
      ]),
    );

    await h.handle.db.execute(
      sql`update cases set owner_role = 'directorate', deadline_at = now() - interval '1 hour' where id = ${id}`,
    );
    await h.app.services.escalation.run(new Date());
    const [last] = await rows<{ kind: string }>(
      sql`select kind from case_events where case_id = ${id} order by created_at desc limit 1`,
    );
    expect(last!.kind).toBe('deadline_missed');
  });
});

describe('notifications', () => {
  it('holds SMS and WhatsApp in quiet hours, sends them at 07:00 IST, and honours a WhatsApp opt-out', async () => {
    const phone = '9876543210';
    await h.handle.db.execute(sql`update users set phone = ${phone} where id = ${coachUser}`);
    await h.handle.db.execute(
      sql`insert into devices (id, user_id, platform, push_token) values (${uuidv7()}, ${coachUser}, 'android', 'ExponentPushToken[test]')`,
    );
    await h.app.services.config.set('feature.whatsapp', true, 'test', null);
    const prefs = await h.inject('PUT', '/api/v1/notifications/preferences', {
      token: coach,
      body: { push: true, sms: true, whatsapp: true, digest: true },
    });
    expect(prefs.json()).toEqual({ push: true, sms: true, whatsapp: true, digest: true });

    const n = h.app.services.notifications;
    const params = {
      type: 'Absence',
      subject: 'Asha Verma',
      reason: 'Absent 3 times.',
      deadline: '10-12-2026',
    };
    const night = ist('2026-12-07T22:30:00');
    await h.handle.db.transaction((tx) =>
      n.notify(coachUser, 'case_opened', params, { link: '/alerts/x1' }, tx, night),
    );
    const queued = await rows<{ channel: string; status: string; scheduled_for: Date }>(
      sql`select channel, status, scheduled_for from notifications where link = '/alerts/x1' order by channel`,
    );
    expect(queued.map((q) => [q.channel, q.status])).toEqual([
      ['in_app', 'sent'],
      ['push', 'queued'],
      ['sms', 'held'],
      ['whatsapp', 'held'],
    ]);
    expect(new Date(queued[2]!.scheduled_for)).toEqual(ist('2026-12-08T07:00:00'));

    await n.dispatch(ist('2026-12-07T23:00:00'));
    expect(h.sms.sent.filter((m) => m.template === 'case_opened')).toHaveLength(0);
    expect(push.sent.at(-1)?.tokens).toEqual(['ExponentPushToken[test]']);
    await n.dispatch(ist('2026-12-08T07:01:00'));
    expect(h.sms.last(phone)?.text).toContain('New case: Absence');
    expect(whatsapp.sent.at(-1)).toMatchObject({ to: phone, template: 'case_opened', lang: 'en' });
    const [log] = await rows<{ recipient: string }>(
      sql`select recipient from message_log where channel = 'sms' order by created_at desc limit 1`,
    );
    expect(log!.recipient).toBe('98******10');

    const flagPath = `/api/v1/admin/flags/whatsapp/institutions/${asha.institutionId}`;
    const toggle = (value: boolean | null) =>
      h.inject('PUT', flagPath, { token: admin, body: { value, reason: 'Site preference' } });
    const scoped = {
      link: '/alerts/scoped',
      institutionId: asha.institutionId,
      channels: ['whatsapp'] as const,
    };
    try {
      expect((await toggle(true)).statusCode).toBe(200);
      await h.app.services.config.set('feature.whatsapp', false, 'Default off', null);
      await n.notify(coachUser, 'case_opened', params, scoped, h.handle.db, night);
      expect(
        await rows(sql`select id from notifications where link = '/alerts/scoped' and channel = 'whatsapp'`),
      ).toHaveLength(1);
      expect((await toggle(false)).statusCode).toBe(200);
      await h.app.services.config.set('feature.whatsapp', true, 'Default on', null);
      const before = whatsapp.sent.length;
      await n.dispatch(ist('2026-12-08T07:02:00'));
      expect(whatsapp.sent.length).toBe(before);
      await n.notify(coachUser, 'case_opened', params, scoped, h.handle.db, night);
      expect(
        await rows(
          sql`select error from notifications where link = '/alerts/scoped' and channel = 'whatsapp'`,
        ),
      ).toEqual([{ error: 'feature_disabled' }]);
      expect(
        await n.sendDirect(phone, 'en', 'case_opened', params, ['whatsapp', 'sms'], asha.institutionId),
      ).toEqual({ channel: 'sms' });
    } finally {
      await toggle(null);
      await h.app.services.config.set('feature.whatsapp', true, 'Restore default', null);
    }

    // Queued before the opt-out, sent after it: the opt-out still wins.
    const morning = ist('2026-12-08T09:00:00');
    await h.handle.db.transaction((tx) =>
      n.notify(coachUser, 'case_opened', params, { link: '/alerts/x2' }, tx, morning),
    );
    await h.inject('PUT', '/api/v1/notifications/preferences', {
      token: coach,
      body: { push: true, sms: true, whatsapp: false, digest: true },
    });
    await h.handle.db.execute(sql`update users set phone = ${phone} where id = ${coachUser}`);
    const sentBefore = whatsapp.sent.length;
    await n.dispatch(ist('2026-12-08T09:01:00'));
    expect(whatsapp.sent.length).toBe(sentBefore);
    const [wa] = await rows<{ status: string; error: string }>(
      sql`select status, error from notifications where link = '/alerts/x2' and channel = 'whatsapp'`,
    );
    expect(wa).toEqual({ status: 'failed', error: 'opted_out' });
    await h.handle.db.transaction((tx) =>
      n.notify(coachUser, 'case_opened', params, { link: '/alerts/x3' }, tx, morning),
    );
    const channels = await rows<{ channel: string }>(
      sql`select channel from notifications where link = '/alerts/x3'`,
    );
    expect(channels.map((c) => c.channel)).not.toContain('whatsapp');
  });

  it('sends one digest a day after the configured hour', async () => {
    const n = h.app.services.notifications;
    expect(await n.digest(ist('2026-12-09T06:00:00'))).toBe(0);
    const first = await n.digest(ist('2026-12-09T08:30:00'));
    expect(first).toBeGreaterThan(0);
    expect(await n.digest(ist('2026-12-09T09:30:00'))).toBe(0);
  });
});

describe('analytics events and simulation', () => {
  it('opens a stalled case from a status change and closes it when the data is corrected', async () => {
    await h.handle.db.execute(
      sql`update progress_status set is_latest = false where athlete_id = ${ravi.id}`,
    );
    await h.handle.db.execute(sql`
      insert into progress_status (id, athlete_id, cycle_end, composite_c, status, reasons, rule_version, is_latest)
      values (${uuidv7()}, ${ravi.id}, ${today()}, 0.1, 'stalled', '["below_expected"]', 't', true)`);
    await h.handle.db
      .execute(sql`insert into outbox (id, topic, payload) values (${uuidv7()}, 'analytics.status_changed',
      ${JSON.stringify({ athleteId: ravi.id, from: 'watch', to: 'stalled', cycleEnd: today() })}::jsonb)`);
    const engine = h.app.services.alerts;
    await engine.processOutbox();
    const [c] = await rows<{ id: string }>(
      sql`select id from cases where athlete_id = ${ravi.id} and type = 'stalled' and state = 'new'`,
    );
    expect(c).toBeTruthy();

    await h.handle.db.execute(
      sql`update progress_status set status = 'on_track' where athlete_id = ${ravi.id} and is_latest`,
    );
    await h.handle.db
      .execute(sql`insert into outbox (id, topic, payload) values (${uuidv7()}, 'analytics.data_corrected',
      ${JSON.stringify({ athleteId: ravi.id })}::jsonb)`);
    const out = await engine.processOutbox();
    expect(out.closed).toBeGreaterThanOrEqual(1);
    expect(await caseRow(c!.id)).toMatchObject({ state: 'resolved', outcome_code: 'data_corrected' });
  });

  it('simulates a threshold change over the last quarter and versions rule changes', async () => {
    const sim = (params: Record<string, number>) =>
      h.inject('POST', '/api/v1/alert-rules/absence/simulate', { token: admin, body: { params } });
    const strict = (await sim({ streak: 99, rate4wMin: 0 })).json();
    expect(strict.points).toHaveLength(14);
    expect(strict.proposed.alerts).toBe(0);
    const loose = (await sim({ rate4wMin: 1.01 })).json();
    expect(loose.proposed.alerts).toBeGreaterThanOrEqual(loose.current.alerts);
    expect(loose.proposed.subjects).toBeGreaterThan(0);

    const patch = (version: number) =>
      h.inject('PATCH', '/api/v1/alert-rules/absence', {
        token: admin,
        body: { params: { streak: 4 }, version },
      });
    expect((await patch(1)).json()).toMatchObject({ type: 'absence', version: 2 });
    expect((await patch(1)).statusCode).toBe(412);
    const [rule] = await rows<{ params: { streak: number; rate4wMin: number } }>(
      sql`select params from alert_rules where type = 'absence'`,
    );
    expect(rule!.params).toEqual({ streak: 4, rate4wMin: 0.6 });
  });
});
