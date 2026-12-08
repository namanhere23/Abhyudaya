import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createHarness, type Harness } from '../test/harness';
import type { WhatsAppAdapter } from './whatsapp';

let h: Harness;
const down: WhatsAppAdapter = {
  name: 'whatsapp_cloud',
  send: async () => {
    throw new Error('http_500');
  },
};
const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;

beforeAll(async () => {
  h = await createHarness({ adapters: { whatsapp: down } });
  await h.app.services.config.set('feature.whatsapp', true, 'Exercise provider delivery', null);
}, 240_000);
afterAll(() => h?.close());

describe('a provider outage (P21-T02 review focus)', () => {
  it('marks the message failed and logs the provider error without throwing', async () => {
    const [user] = await rows<{ id: string }>(
      sql`select id from users where phone is not null order by id limit 1`,
    );
    const [n] = await rows<{ id: string }>(sql`
      insert into notifications (id, user_id, channel, template, params, title, body, status, scheduled_for)
      values (gen_random_uuid(), ${user!.id}, 'whatsapp', 'case_opened', '{}'::jsonb, 'T', 'B', 'queued', now() - interval '1 minute')
      returning id`);

    const out = await h.app.services.notifications.dispatch(new Date());
    expect(out.failed).toBeGreaterThanOrEqual(1);
    const [row] = await rows<{ status: string; error: string }>(
      sql`select status, error from notifications where id = ${n!.id}`,
    );
    expect(row).toEqual({ status: 'failed', error: 'http_500' });
    const [log] = await rows<{ status: string; provider: string }>(
      sql`select status, provider from message_log where channel = 'whatsapp' order by created_at desc limit 1`,
    );
    expect(log).toEqual({ status: 'failed:http_500', provider: 'whatsapp_cloud' });
  });
});
