import type {
  WearableCohort,
  WearableContext,
  WearableTimeline,
  WearableMember,
  WearableGrant,
  WearableReading,
} from '@khel/core';
import type { ApiClient } from './index';
export function wearablesApi(c: ApiClient) {
  const base = '/wearables';
  return {
    sleep: (id: string, date: string) =>
      c.get<ReturnType<typeof import('@khel/core').sleepComparisons>>(base + '/' + id + '/sleep', { date }),
    context: (id: string, date: string) => c.get<WearableContext>(base + '/' + id + '/context', { date }),
    review: (id: string, pending: boolean) => c.post(base + '/' + id + '/review', { pending }),
    pdf: (id: string, date: string, lang: 'hi' | 'en') =>
      c.download(base + '/' + id + '/pdf', { date, lang }),
    share: (id: string, flags: { coach: boolean; regional: boolean }) =>
      c.patch(base + '/' + id + '/sharing', flags),
    own: () => c.get<{ athleteId: string }[]>(base + '/own-connections'),
    providers: () => c.get<{ file: boolean; google: boolean }>(base + '/providers'),
    googleStatus: (id: string) =>
      c.get<{ due: boolean; authorized: boolean }>(base + '/' + id + '/google/status'),
    googleStart: (id: string) => c.post<{ url: string }>(base + '/' + id + '/google/start', {}),
    googleFinish: (id: string, code: string, state: string) =>
      c.post(base + '/' + id + '/google/finish', { code, state }),
    googleSync: (id: string) => c.post<{ accepted: number }>(base + '/' + id + '/google/sync', {}),
    members: (athleteId?: string) => c.get<WearableMember[]>(base + '/members', athleteId ? { athleteId } : {}),
    cohort: () => c.get<WearableCohort>(base + '/cohort'),
    grant: (id: string, grant: WearableGrant) => c.post<{ id: string }>(base + '/' + id + '/grant', grant),
    erase: (id: string) =>
      c.delete<{ erased: boolean; providerRevoked: boolean }>(base + '/' + id + '/grant'),
    timeline: (id: string, date: string) => c.get<WearableTimeline>(base + '/' + id + '/timeline', { date }),
    import: (id: string, readings: WearableReading[]) =>
      c.post<{ accepted: number; duplicates: number }>(base + '/' + id + '/batches', { readings }),
    demo: (stage: 'baseline' | 'correction') =>
      c.post<{ athleteId: string; date: string; accepted: number }>(base + '/demo', { stage }),
  };
}
