import { NetworkError, type CaseSummary } from '@khel/api-client';
import {
  addDays,
  isoDate,
  sortCaseInbox,
  type CaseTransitionInput,
  type SyncReferencePack,
} from '@khel/core';

/** Meta key under which the phone keeps its last copy of the inbox, for reading offline. */
export const CASE_CACHE_KEY = 'cases_inbox';

export interface InboxResult {
  rows: CaseSummary[];
  /** When the rows were fetched (ISO); older than now when read from the cache. */
  fetchedAt: string | null;
  /** True when the server could not be reached and the rows are the cached copy. */
  offline: boolean;
}

interface CaseSource {
  list: (q: { state: 'open' }) => Promise<CaseSummary[]>;
}
interface MetaStore {
  getMeta: (key: string) => Promise<string | null>;
  setMeta: (key: string, value: string | null) => Promise<unknown>;
}

/**
 * Cases are worked online (the workflow checks versions and scope on the server), but the inbox must still
 * open in the field: each successful load is cached, and without a network the cached copy is shown.
 */
export async function loadInbox(
  source: CaseSource,
  store: MetaStore,
  now = new Date(),
): Promise<InboxResult> {
  try {
    const rows = sortCaseInbox(await source.list({ state: 'open' }));
    const fetchedAt = now.toISOString();
    await store.setMeta(CASE_CACHE_KEY, JSON.stringify({ fetchedAt, rows }));
    return { rows, fetchedAt, offline: false };
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    const raw = await store.getMeta(CASE_CACHE_KEY);
    if (!raw) return { rows: [], fetchedAt: null, offline: true };
    const cached = JSON.parse(raw) as { fetchedAt: string; rows: CaseSummary[] };
    return { rows: sortCaseInbox(cached.rows), fetchedAt: cached.fetchedAt, offline: true };
  }
}

export type QuickAction = 'acknowledge' | 'resolve' | 'dismiss';

/** The transition a quick action sends; resolve and dismiss need the code the user chose. */
export function transitionFor(
  c: Pick<CaseSummary, 'version'>,
  action: QuickAction,
  code?: string,
): CaseTransitionInput {
  if (action === 'acknowledge') return { to: 'acknowledged', version: c.version };
  if (action === 'resolve') return { to: 'resolved', outcomeCode: code, version: c.version };
  return { to: 'dismissed', dismissReasonCode: code, version: c.version };
}

/** Actions a case offers on the phone in its current step. */
export function actionsFor(c: Pick<CaseSummary, 'state'>): (QuickAction | 'snooze')[] {
  if (c.state === 'resolved' || c.state === 'dismissed') return [];
  return c.state === 'new'
    ? ['acknowledge', 'snooze', 'resolve', 'dismiss']
    : ['snooze', 'resolve', 'dismiss'];
}

/** Snooze dates offered as chips: one week and the longest allowed, never past the limit. */
export function snoozeChoices(today: string, maxDays: number): { days: number; until: string }[] {
  return [...new Set([7, 14, maxDays].filter((d) => d <= maxDays))].map((days) => ({
    days,
    until: isoDate(addDays(today, days)),
  }));
}

/**
 * Codes for a case action, from the reference pack. "Recovered" is left out: it needs a follow-up
 * result, which the web case panel shows.
 */
export function codesFor(
  pack: SyncReferencePack | null,
  category: 'case_outcome' | 'dismiss_reason' | 'snooze_reason',
) {
  return (pack?.reasonCodes ?? []).filter(
    (r) => r.category === category && !(category === 'case_outcome' && r.code === 'recovered'),
  );
}
