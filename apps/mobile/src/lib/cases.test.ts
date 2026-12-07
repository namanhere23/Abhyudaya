import { describe, expect, it } from 'vitest';
import { NetworkError, type CaseSummary } from '@khel/api-client';
import type { SyncReferencePack } from '@khel/core';
import { actionsFor, CASE_CACHE_KEY, codesFor, loadInbox, snoozeChoices, transitionFor } from './cases';

const row = (id: string, deadlineAt: string, overdue = false) =>
  ({ id, deadlineAt, overdue, state: 'new', version: 1 }) as CaseSummary;

class Meta {
  data = new Map<string, string>();
  async getMeta(k: string) {
    return this.data.get(k) ?? null;
  }
  async setMeta(k: string, v: string | null) {
    if (v === null) this.data.delete(k);
    else this.data.set(k, v);
  }
}

describe('mobile case inbox', () => {
  it('sorts and caches what it loads, and shows the cached copy without a network', async () => {
    const meta = new Meta();
    const online = await loadInbox(
      { list: async () => [row('a', '2026-12-20'), row('b', '2026-12-30', true), row('c', '2026-12-10')] },
      meta,
      new Date('2026-12-07T05:00:00Z'),
    );
    expect(online.rows.map((r) => r.id)).toEqual(['b', 'c', 'a']);
    expect(meta.data.has(CASE_CACHE_KEY)).toBe(true);

    const offline = await loadInbox(
      {
        list: async () => {
          throw new NetworkError('offline');
        },
      },
      meta,
    );
    expect(offline).toMatchObject({ offline: true, fetchedAt: '2026-12-07T05:00:00.000Z' });
    expect(offline.rows.map((r) => r.id)).toEqual(['b', 'c', 'a']);
  });

  it('passes server refusals through instead of hiding them behind the cache', async () => {
    const err = new Error('forbidden');
    await expect(loadInbox({ list: async () => Promise.reject(err) }, new Meta())).rejects.toBe(err);
  });

  it('builds transitions with the version, and offers only the actions of the current step', () => {
    const c = { version: 4, state: 'acknowledged' as const };
    expect(transitionFor(c, 'acknowledge')).toEqual({ to: 'acknowledged', version: 4 });
    expect(transitionFor(c, 'resolve', 'improved')).toEqual({
      to: 'resolved',
      outcomeCode: 'improved',
      version: 4,
    });
    expect(transitionFor(c, 'dismiss', 'false_alarm')).toEqual({
      to: 'dismissed',
      dismissReasonCode: 'false_alarm',
      version: 4,
    });
    expect(actionsFor({ state: 'new' })).toContain('acknowledge');
    expect(actionsFor(c)).not.toContain('acknowledge');
    expect(actionsFor({ state: 'resolved' })).toEqual([]);
  });

  it('keeps snoozes within the limit and leaves "recovered" to the web panel', () => {
    expect(snoozeChoices('2026-12-07', 30)).toEqual([
      { days: 7, until: '2026-12-14' },
      { days: 14, until: '2026-12-21' },
      { days: 30, until: '2027-01-06' },
    ]);
    expect(snoozeChoices('2026-12-07', 10).map((s) => s.days)).toEqual([7, 10]);
    const pack = {
      reasonCodes: [
        { category: 'case_outcome', code: 'recovered', labelEn: 'Recovered', labelHi: '' },
        { category: 'case_outcome', code: 'improved', labelEn: 'Improved', labelHi: '' },
      ],
    } as SyncReferencePack;
    expect(codesFor(pack, 'case_outcome').map((r) => r.code)).toEqual(['improved']);
  });
});
