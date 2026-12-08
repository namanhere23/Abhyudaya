import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { ApiClient } from '@khel/api-client';
import { LocalTokenStore } from './api';
import { offlineQueue, type OfflineQueue } from './offline-queue';

function subscribeOnline(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}
/** Counts are owner-filtered; automatic replay stops on auth failure until an explicit retry/re-auth. */
export function useOfflineQueue(
  client: ApiClient,
  owner: string,
  enabled: boolean,
  queue: OfflineQueue = offlineQueue,
) {
  const online = useOnline();
  const [counts, setCounts] = useState({ pending: 0, failed: 0 });
  const [syncing, setSyncing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    let alive = true;
    setCounts({ pending: 0, failed: 0 });
    setStorageError(false);
    const refresh = () =>
      void queue
        .counts(owner)
        .then((c) => {
          if (alive) setCounts(c);
        })
        .catch(() => {
          if (alive) setStorageError(true);
        });
    refresh();
    const off = queue.subscribe(refresh);
    return () => {
      alive = false;
      off();
    };
  }, [queue, owner]);
  const flush = useCallback(async () => {
    if (!enabled || !owner) return;
    setSyncing(true);
    try {
      const token = new LocalTokenStore().get()?.accessToken ?? '';
      const result = await queue.flush(client, owner, token);
      setPaused(result.paused);
      setStorageError(false);
      return result;
    } catch {
      setStorageError(true);
    } finally {
      setSyncing(false);
    }
  }, [client, enabled, owner, queue]);
  useEffect(() => {
    if (online && enabled && counts.pending > 0 && !paused && !storageError) void flush();
  }, [online, enabled, counts.pending, paused, storageError, flush]);
  return { online, ...counts, syncing, paused, storageError, flush };
}
