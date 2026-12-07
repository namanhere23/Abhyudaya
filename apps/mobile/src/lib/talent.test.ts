import { describe, expect, it } from 'vitest';
import { NetworkError, type WatchlistEntry } from '@khel/api-client';
import { loadWatchlist, nominationFor, signalText, sortWatchlist, WATCHLIST_CACHE_KEY } from './talent';

const ID = '0190a000-0000-7000-8000-0000000000e1';
const entry = (over: Partial<WatchlistEntry>): WatchlistEntry =>
  ({
    athleteId: ID,
    nameEn: 'Asha Verma',
    signal: 80,
    lower: 70,
    upper: 88,
    flags: [],
    nominations: 0,
    ...over,
  }) as WatchlistEntry;

const memoryStore = () => {
  const m = new Map<string, string | null>();
  return {
    getMeta: async (k: string) => m.get(k) ?? null,
    setMeta: async (k: string, v: string | null) => m.set(k, v),
    m,
  };
};

describe('coach watchlist on the phone', () => {
  it('orders by signal with signal-less (nominated only) athletes last', () => {
    const rows = sortWatchlist([
      entry({ nameEn: 'B', signal: null }),
      entry({ nameEn: 'C', signal: 60 }),
      entry({ nameEn: 'A', signal: 91 }),
    ]);
    expect(rows.map((r) => r.nameEn)).toEqual(['A', 'C', 'B']);
  });

  it('caches each load and falls back to the cached copy offline', async () => {
    const store = memoryStore();
    const now = new Date('2026-12-07T05:00:00Z');
    const online = await loadWatchlist({ watchlist: async () => [entry({})] }, store, now);
    expect(online).toMatchObject({ offline: false, fetchedAt: now.toISOString() });
    expect(store.m.get(WATCHLIST_CACHE_KEY)).toContain(ID);
    const offline = await loadWatchlist(
      {
        watchlist: async () => {
          throw new NetworkError('offline');
        },
      },
      store,
    );
    expect(offline).toMatchObject({ offline: true, fetchedAt: now.toISOString() });
    expect(offline.rows).toHaveLength(1);
    await expect(
      loadWatchlist(
        {
          watchlist: async () => {
            throw new Error('server');
          },
        },
        store,
      ),
    ).rejects.toThrow('server');
  });

  it('shows the signal with its range', () => {
    expect(signalText({ signal: 84.4, lower: 76.1, upper: 90.6 })).toBe('84 (76–91)');
    expect(signalText({ signal: null, lower: null, upper: null })).toBeNull();
  });

  it('validates a nomination with the shared schema before sending', () => {
    expect(nominationFor(null, 'Fast learner')).toEqual({ ok: false, field: 'athlete' });
    expect(nominationFor(ID, 'abc')).toEqual({ ok: false, field: 'reason' });
    expect(nominationFor(ID, '  Fastest in the squad  ')).toEqual({
      ok: true,
      body: { athleteId: ID, reason: 'Fastest in the squad' },
    });
  });
});
