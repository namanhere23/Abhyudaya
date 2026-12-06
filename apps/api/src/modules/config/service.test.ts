import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb } from '@khel/db/testing';
import { ConfigService } from './service';

let handle: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  handle = await createTestDb();
});
afterAll(async () => handle?.close());

describe('ConfigService', () => {
  it('refreshes an expired cache through the caller’s transaction instead of waiting on the pool', async () => {
    // ttl 0: every read reloads, as happens after a long-running request (e.g. a 2,000-row import).
    const config = new ConfigService(handle.db, 0);
    const deadline = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('config read deadlocked')), 5_000),
    );
    const read = handle.db.transaction(async (tx) => config.getNumber('training.late_entry_days', tx));
    await expect(Promise.race([read, deadline])).resolves.toBe(7);
  });
});
