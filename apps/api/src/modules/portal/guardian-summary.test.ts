import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createHarness, type Harness } from '../../test/harness';
import { GuardianSummaryJob, previousIstMonth } from './guardian-summary';

let h: Harness;
let job: GuardianSummaryJob;
/** A guardian with an account, and one (of another athlete) without. */
let withAccount: { athleteId: string; userId: string };
let noAccount: { athleteId: string; guardianId: string; phone: string };
let withdrawn: { athleteId: string; phone: string };

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const consent = (athleteId: string, on: boolean) =>
  h.handle.db.execute(sql`
    update athletes set consent_purposes = ${
      on
        ? sql`(consent_purposes - 'guardian_messages') || '["guardian_messages"]'::jsonb`
        : sql`consent_purposes - 'guardian_messages'`
    } where id = ${athleteId}`);

// 2 December 2026, 10:30 IST: the summary for November is due.
const DUE = new Date('2026-12-02T05:00:00Z');

beforeAll(async () => {
  h = await createHarness();
  const s = h.app.services;
  job = new GuardianSummaryJob(h.handle.db, s.config, s.audit, s.notifications);
  // Only the athletes under test consent to guardian messages.
  await h.handle.db.execute(
    sql`update athletes set consent_purposes = consent_purposes - 'guardian_messages'`,
  );
  [withAccount] = (await rows<typeof withAccount>(sql`
    select g.athlete_id "athleteId", g.user_id "userId" from guardians g
    where g.user_id is not null and g.deleted_at is null order by g.athlete_id limit 1`)) as [
    typeof withAccount,
  ];
  [noAccount] = (await rows<typeof noAccount>(sql`
    select g.athlete_id "athleteId", g.id "guardianId", g.phone from guardians g
    join athletes a on a.id = g.athlete_id and a.status = 'active'
    where g.user_id is null and g.deleted_at is null and g.athlete_id <> ${withAccount.athleteId}
      and g.athlete_id in (select athlete_id from attendance)
      and (select count(*) from guardians x where x.athlete_id = g.athlete_id and x.deleted_at is null) = 1
    order by g.athlete_id limit 1`)) as [typeof noAccount];
  [withdrawn] = (await rows<typeof withdrawn>(sql`
    select g.athlete_id "athleteId", g.phone from guardians g
    where g.user_id is null and g.deleted_at is null
      and g.athlete_id not in (${withAccount.athleteId}, ${noAccount.athleteId})
    order by g.athlete_id limit 1`)) as [typeof withdrawn];
  await consent(withAccount.athleteId, true);
  await consent(noAccount.athleteId, true);
  // Consent given and then withdrawn: the current consent is what counts.
  await consent(withdrawn.athleteId, true);
  await consent(withdrawn.athleteId, false);
  await s.notifications.setPreferences(
    withAccount.userId,
    {
      push: true,
      sms: true,
      whatsapp: false,
      digest: true,
    },
    h.handle.db,
  );
}, 240_000);
afterAll(() => h?.close());

describe('guardian monthly summary (FR-ATH-02, P21-T08)', () => {
  it('works out last month in IST', () => {
    expect(previousIstMonth(DUE)).toEqual({ month: '2026-11', from: '2026-11-01', to: '2026-12-01' });
    // 31 Dec 20:00 UTC is already 1 January in India.
    expect(previousIstMonth(new Date('2026-12-31T20:00:00Z')).month).toBe('2026-12');
  });

  it('waits for the configured day and hour', async () => {
    expect((await job.run(new Date('2026-12-01T12:00:00Z'))).ran).toBe(false);
    expect((await job.run(new Date('2026-12-02T03:00:00Z'))).ran).toBe(false); // 08:30 IST
  });

  it('sends last month in numbers that match the attendance, once', async () => {
    const before = h.sms.sent.length;
    const out = await job.run(DUE);
    expect(out).toMatchObject({ ran: true, month: '2026-11', skipped: 0 });
    expect(out.sent).toBe(2);

    // Guardian with an account: in the inbox, and by SMS because they chose it.
    const notes = await rows<{ channel: string; body: string; params: Record<string, unknown> }>(sql`
      select channel, body, params from notifications
      where user_id = ${withAccount.userId} and template = 'guardian_monthly' order by channel`);
    expect(notes.map((n) => n.channel)).toEqual(['in_app', 'sms']);

    // Guardian without an account: one SMS (WhatsApp is switched off), logged without the full number.
    const [att] = await rows<{ sessions: number; attended: number }>(sql`
      select count(*)::int sessions, count(*) filter (where a.status = 'present')::int attended
      from attendance a join training_sessions t on t.id = a.session_id
      where a.athlete_id = ${noAccount.athleteId} and a.deleted_at is null and t.deleted_at is null
        and t.session_date >= '2026-11-01' and t.session_date < '2026-12-01'`);
    const texts = h.sms.sent.slice(before).filter((m) => m.to === noAccount.phone);
    expect(texts).toHaveLength(1);
    const pct = att!.sessions ? Math.round((att!.attended / att!.sessions) * 100) : 0;
    expect(texts[0]!.text).toContain(`${att!.sessions} में से ${att!.attended}`); // Hindi by default
    expect(texts[0]!.text).toContain(`(${pct}%)`);
    const [logged] = await rows<{ n: number }>(sql`
      select count(*)::int n from message_log where template = 'guardian_monthly' and channel = 'sms'
      and status = 'sent' and recipient = ${`${noAccount.phone.slice(0, 2)}******${noAccount.phone.slice(-2)}`}`);
    expect(logged!.n).toBe(1);

    // Withdrawn consent: nothing.
    expect(h.sms.sent.slice(before).some((m) => m.to === withdrawn.phone)).toBe(false);

    // A second run in the same month sends nothing more.
    const again = await job.run(new Date(DUE.getTime() + 3 * 3_600_000));
    expect(again.ran).toBe(false);
    expect(h.sms.sent.slice(before).filter((m) => m.to === noAccount.phone)).toHaveLength(1);
  });
});
