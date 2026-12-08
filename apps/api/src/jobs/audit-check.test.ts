import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createHarness, type Harness } from '../test/harness';
import { AuditCheckJob } from './audit-check';

let h: Harness;
let job: AuditCheckJob;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
/** A UTC instant that is `hour`:00 IST on 2026-12-10 (or the next day). */
const ist = (hour: number, day = 10) => new Date(Date.UTC(2026, 11, day, hour, 0) - 330 * 60_000);

beforeAll(async () => {
  h = await createHarness();
  const { db, config, audit, notifications } = h.app.services;
  job = new AuditCheckJob(db, config, audit, notifications);
  // The demo seed may hold no audit events; give the chain a few links to check.
  for (let i = 0; i < 6; i++)
    await audit.append({ action: 'test.event', objectType: 'test', details: { i } });
}, 240_000);
afterAll(() => h?.close());

describe('daily audit-chain integrity check (FR-ADM-03, P21-T01)', () => {
  it('waits for the configured hour, then runs once a day and records the result', async () => {
    const early = await job.run(ist(0));
    expect(early.ran).toBe(false);

    const first = await job.run(ist(3));
    expect(first).toMatchObject({ ran: true, ok: true, brokenAtSeq: null });
    expect(first.checked).toBeGreaterThanOrEqual(6);
    const [last] = await rows<{ action: string; details: { ok: boolean } }>(
      sql`select action, details from audit_events order by seq desc limit 1`,
    );
    expect(last).toMatchObject({ action: 'audit.integrity_checked', details: { ok: true } });

    expect((await job.run(ist(9))).ran).toBe(false);
    expect((await job.run(ist(3, 11))).ran).toBe(true);
  });

  it('reports the first broken link and alerts the administrators', async () => {
    const [target] = await rows<{ seq: number }>(
      sql`select seq from audit_events where action = 'test.event' order by seq limit 1`,
    );
    await h.handle.db.execute(sql`update audit_events set details = '{"i":99}' where seq = ${target!.seq}`);

    const out = await job.run(ist(3, 12));
    expect(out).toMatchObject({ ran: true, ok: false, brokenAtSeq: target!.seq });

    const alerted = await rows<{ role: string }>(sql`
      select distinct p.role from notifications n join positions p on p.holder_user_id = n.user_id
      where n.template = 'audit_chain_broken' and n.channel = 'in_app'`);
    expect(alerted.map((r) => r.role)).toContain('mis_admin');
  });
});
