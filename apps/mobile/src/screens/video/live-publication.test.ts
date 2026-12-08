import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@khel/api-client';
import { type LiveRepInput, uuidv7 } from '@khel/core';
import { OfflineStore } from '../../offline/store';
import { nodeSqlite } from '../../test/node-sqlite';
import { confirmOutlier, livePublications, publishQueuedSets, queueLiveSet } from './live-publication';

describe('offline live sets', () => {
  let driver: ReturnType<typeof nodeSqlite>;
  let store: OfflineStore;
  let input: LiveRepInput;
  beforeEach(async () => {
    driver = nodeSqlite();
    store = new OfflineStore(driver);
    await store.init();
    input = {
      sessionId: uuidv7(),
      testCode: 'CURL_UPS',
      criteria: { joint: 'hip', low: 75, high: 120, minRepMs: 500 },
      measuredOn: '2026-12-09',
      modelVersion: 'test',
      count: 1,
      samples: Array.from({ length: 21 }, (_, i) => [
        Math.round((i * 1000) / 30),
        i === 0 || i === 20 ? 160 : 70,
      ]),
    };
    await queueLiveSet(store, 'owner', 'athlete', input);
  });
  afterEach(() => driver.close());

  it('recovers a pending set, retries under its owner and drops the signal after publication', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ resultId: uuidv7(), value: 1 });
    await publishQueuedSets(store, 'other', send);
    expect(send).not.toHaveBeenCalled();
    await publishQueuedSets(store, 'owner', send);
    store = new OfflineStore(driver);
    expect((await livePublications(store, 'owner'))[0]?.state).toBe('pending');
    await Promise.all([publishQueuedSets(store, 'owner', send), publishQueuedSets(store, 'owner', send)]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0]).toEqual(send.mock.calls[1]);
    const [saved] = await livePublications(store, 'owner');
    expect(saved).toMatchObject({ state: 'published', count: 1 });
    expect(saved).not.toHaveProperty('input');
  });

  it('waits for explicit outlier confirmation before resubmitting', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(422, {
          type: 'rule-violation',
          title: 'Not accepted',
          status: 422,
          code: 'big_change',
          errorId: 'test',
        }),
      )
      .mockResolvedValue({ resultId: uuidv7(), value: 1 });
    await publishQueuedSets(store, 'owner', send);
    const [job] = await livePublications(store, 'owner');
    expect(job?.state).toBe('review');
    await publishQueuedSets(store, 'owner', send);
    expect(send).toHaveBeenCalledTimes(1);
    await confirmOutlier(store, 'owner', job!);
    await publishQueuedSets(store, 'owner', send);
    expect(send).toHaveBeenLastCalledWith('athlete', { ...input, confirmedOutlier: true });
  });

  it('cannot restore a receipt after sign-out wiped the device', async () => {
    await publishQueuedSets(store, 'owner', async () => {
      await store.wipe();
      return { resultId: uuidv7(), value: 1 };
    });
    expect(await livePublications(store, 'owner')).toEqual([]);
  });
});
