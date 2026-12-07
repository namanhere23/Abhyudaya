import { describe, expect, it } from 'vitest';
import { NetworkError, type PortalView } from '@khel/api-client';
import { loadPortal, portalCacheKey } from './portal';

const memory = () => {
  const m = new Map<string, string | null>();
  return {
    m,
    getMeta: async (k: string) => m.get(k) ?? null,
    setMeta: async (k: string, v: string | null) => m.set(k, v),
  };
};
const view = { athlete: { id: 'a1', nameEn: 'Asha Verma' } } as unknown as PortalView;

describe('portal offline cache (P19)', () => {
  it('caches a fresh view and serves it when offline', async () => {
    const store = memory();
    const now = new Date('2026-12-07T05:00:00Z');
    const fresh = await loadPortal(async () => view, store, 'a1', now);
    expect(fresh).toEqual({ view, fetchedAt: now.toISOString(), offline: false });
    expect(store.m.has(portalCacheKey('a1'))).toBe(true);

    const offline = await loadPortal(
      async () => {
        throw new NetworkError('offline');
      },
      store,
      'a1',
    );
    expect(offline).toEqual({ view, fetchedAt: now.toISOString(), offline: true });
    expect(
      await loadPortal(
        async () => {
          throw new NetworkError('offline');
        },
        store,
        'a2',
      ),
    ).toEqual({ view: null, fetchedAt: null, offline: true });
  });

  it('passes other errors to the caller', async () => {
    await expect(
      loadPortal(
        async () => {
          throw new Error('forbidden');
        },
        memory(),
        'a1',
      ),
    ).rejects.toThrow('forbidden');
  });
});
