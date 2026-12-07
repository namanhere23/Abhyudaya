import { NetworkError, type PortalView } from '@khel/api-client';

/** Meta key prefix under which the phone keeps each athlete's last portal view, for reading offline. */
export const PORTAL_CACHE_PREFIX = 'portal_view';

interface MetaStore {
  getMeta: (key: string) => Promise<string | null>;
  setMeta: (key: string, value: string | null) => Promise<unknown>;
}

export interface PortalResult {
  view: PortalView | null;
  fetchedAt: string | null;
  offline: boolean;
}

export const portalCacheKey = (athleteId: string) => `${PORTAL_CACHE_PREFIX}:${athleteId}`;

/**
 * The athlete/guardian portal view (P19). Each successful load is cached so the family can read the last
 * figures without a network; any error other than "offline" is the caller's to show.
 */
export async function loadPortal(
  fetch: (athleteId: string) => Promise<PortalView>,
  store: MetaStore,
  athleteId: string,
  now = new Date(),
): Promise<PortalResult> {
  try {
    const view = await fetch(athleteId);
    const fetchedAt = now.toISOString();
    await store.setMeta(portalCacheKey(athleteId), JSON.stringify({ fetchedAt, view }));
    return { view, fetchedAt, offline: false };
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    const raw = await store.getMeta(portalCacheKey(athleteId));
    if (!raw) return { view: null, fetchedAt: null, offline: true };
    const cached = JSON.parse(raw) as { fetchedAt: string; view: PortalView };
    return { view: cached.view, fetchedAt: cached.fetchedAt, offline: true };
  }
}
