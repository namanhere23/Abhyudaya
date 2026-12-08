import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useOfflineQueue } from './online';
import { OfflineQueue } from './offline-queue';
import { fakeApi } from '../test/fake-api';

afterEach(() => vi.restoreAllMocks());

describe('offline queue status', () => {
  it('exposes a storage read failure instead of rejecting the status effect', async () => {
    const queue = new OfflineQueue('unavailable-status');
    vi.spyOn(queue, 'counts').mockRejectedValue(new Error('storage unavailable'));
    const flush = vi.spyOn(queue, 'flush');
    const { result } = renderHook(() => useOfflineQueue(fakeApi({}).client, 'owner', true, queue));
    await waitFor(() => expect(result.current.storageError).toBe(true));
    expect(flush).not.toHaveBeenCalled();
  });

  it('stops automatic retries after storage failure and allows an explicit retry', async () => {
    const queue = new OfflineQueue('unavailable-flush');
    const client = fakeApi({}).client;
    vi.spyOn(queue, 'counts').mockResolvedValue({ pending: 1, failed: 0 });
    const flush = vi.spyOn(queue, 'flush').mockRejectedValue(new Error('storage unavailable'));
    const { result, rerender } = renderHook(() => useOfflineQueue(client, 'owner', true, queue));
    await waitFor(() => expect(result.current.storageError).toBe(true));
    rerender();
    expect(flush).toHaveBeenCalledTimes(1);
    await act(async () => {
      await result.current.flush();
    });
    expect(flush).toHaveBeenCalledTimes(2);
    expect(result.current.syncing).toBe(false);
  });
});
