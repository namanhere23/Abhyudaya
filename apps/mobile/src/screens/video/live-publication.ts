import { ApiError, type VideoApi } from '@khel/api-client';
import type { LiveRepInput } from '@khel/core';
import type { OfflineStore } from '../../offline/store';
import { Mutex } from '../../offline/sql';

type Store = Pick<OfflineStore, 'metaEntries' | 'setMeta' | 'replaceMeta'>;
type Send = VideoApi['publishLive'];
type Receipt = { sessionId: string; athleteId: string; testCode: string; count: number; code?: string };
export type LivePublication = Receipt &
  (
    | { state: 'pending' | 'review'; input: LiveRepInput }
    | { state: 'published' | 'rejected'; resultId?: string }
  );
const prefix = (user: string) => 'live-rep/' + user + '/';
const lock = new Mutex();

export async function livePublications(store: Store, user: string) {
  return (await store.metaEntries(prefix(user))).map((r) => JSON.parse(r.value) as LivePublication);
}

export function queueLiveSet(store: Store, user: string, athleteId: string, input: LiveRepInput) {
  const job: LivePublication = {
    sessionId: input.sessionId,
    athleteId,
    testCode: input.testCode,
    count: input.count,
    state: 'pending',
    input,
  };
  return store.setMeta(prefix(user) + input.sessionId, JSON.stringify(job));
}

export function confirmOutlier(store: Store, user: string, job: LivePublication) {
  if (job.state === 'review')
    return queueLiveSet(store, user, job.athleteId, { ...job.input, confirmedOutlier: true });
}

/** Also called by the normal startup, reconnect and foreground sync scheduler. */
export function publishQueuedSets(store: Store, user: string, send: Send) {
  return lock.run(async () => {
    for (const job of await livePublications(store, user)) {
      if (job.state !== 'pending') continue;
      const key = prefix(user) + job.sessionId;
      const { input, ...summary } = job;
      let receipt: LivePublication;
      try {
        const result = await send(job.athleteId, input);
        receipt = { ...summary, state: 'published', count: result.value, resultId: result.resultId };
      } catch (e) {
        if (!(e instanceof ApiError) || e.status >= 500 || [401, 408, 429].includes(e.status)) break;
        const code = e.problem?.code ?? String(e.status);
        receipt = ['big_change', 'implausible'].includes(code)
          ? { ...job, state: 'review', code }
          : { ...summary, state: 'rejected', code };
      }
      // A sign-out can wipe the store while the HTTP call is in flight.
      await store.replaceMeta(key, JSON.stringify(job), JSON.stringify(receipt));
    }
  });
}
