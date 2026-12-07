import { NetworkError, type WatchlistEntry } from '@khel/api-client';
import { nominationInputSchema } from '@khel/core';

/** Meta key under which the phone keeps its last copy of the coach's watchlist, for reading offline. */
export const WATCHLIST_CACHE_KEY = 'talent_watchlist';

export interface WatchlistResult {
  rows: WatchlistEntry[];
  fetchedAt: string | null;
  offline: boolean;
}

interface WatchlistSource {
  watchlist: () => Promise<WatchlistEntry[]>;
}
interface MetaStore {
  getMeta: (key: string) => Promise<string | null>;
  setMeta: (key: string, value: string | null) => Promise<unknown>;
}

/** Highest signal first; athletes without a signal (nominated only) last, by name. */
export function sortWatchlist(rows: readonly WatchlistEntry[]): WatchlistEntry[] {
  return [...rows].sort((a, b) => (b.signal ?? -1) - (a.signal ?? -1) || a.nameEn.localeCompare(b.nameEn));
}

/**
 * The watchlist is computed on the server (weekly run); each successful load is cached so the coach can still
 * read it in the field without a network.
 */
export async function loadWatchlist(
  source: WatchlistSource,
  store: MetaStore,
  now = new Date(),
): Promise<WatchlistResult> {
  try {
    const rows = sortWatchlist(await source.watchlist());
    const fetchedAt = now.toISOString();
    await store.setMeta(WATCHLIST_CACHE_KEY, JSON.stringify({ fetchedAt, rows }));
    return { rows, fetchedAt, offline: false };
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    const raw = await store.getMeta(WATCHLIST_CACHE_KEY);
    if (!raw) return { rows: [], fetchedAt: null, offline: true };
    const cached = JSON.parse(raw) as { fetchedAt: string; rows: WatchlistEntry[] };
    return { rows: sortWatchlist(cached.rows), fetchedAt: cached.fetchedAt, offline: true };
  }
}

/** "84 (76–90)": the signal with its range, rounded for a small screen. */
export function signalText(e: Pick<WatchlistEntry, 'signal' | 'lower' | 'upper'>): string | null {
  if (e.signal === null) return null;
  const r = (v: number | null) => (v === null ? '—' : String(Math.round(v)));
  return `${r(e.signal)} (${r(e.lower)}–${r(e.upper)})`;
}

/**
 * A nomination ready to send, or the reason it is not: the same schema the API validates with, so the phone
 * never sends what the server would refuse.
 */
export function nominationFor(
  athleteId: string | null,
  reason: string,
): { ok: true; body: { athleteId: string; reason: string } } | { ok: false; field: 'athlete' | 'reason' } {
  if (!athleteId) return { ok: false, field: 'athlete' };
  const parsed = nominationInputSchema.safeParse({ athleteId, reason });
  if (!parsed.success)
    return {
      ok: false,
      field: parsed.error.issues.some((i) => i.path[0] === 'reason') ? 'reason' : 'athlete',
    };
  return { ok: true, body: { athleteId: parsed.data.athleteId, reason: parsed.data.reason } };
}
