import { useEffect, useState, useSyncExternalStore } from 'react';
import type { ApiClient } from '@khel/api-client';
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

/** Pending/failed counts of the offline write queue; flushes automatically when the connection returns. */
export function useOfflineQueue(client: ApiClient, queue: OfflineQueue = offlineQueue) {
  const online = useOnline();
  const [counts, setCounts] = useState({ pending: 0, failed: 0 });
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    let alive = true;
    const refresh = () =>
      void queue
        .counts()
        .then((c) => alive && setCounts(c))
        .catch(() => undefined);
    refresh();
    const off = queue.subscribe(refresh);
    return () => {
      alive = false;
      off();
    };
  }, [queue]);

  const flush = async () => {
    setSyncing(true);
    try {
      return await queue.flush(client);
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (online && counts.pending > 0) void flush();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- flush only on reconnect or new work
  }, [online, counts.pending]);

  return { online, ...counts, syncing, flush };
}
