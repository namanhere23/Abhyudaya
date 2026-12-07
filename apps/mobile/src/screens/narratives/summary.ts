import { NetworkError, type Narrative } from '@khel/api-client';

interface MetaStore {
  getMeta: (key: string) => Promise<string | null>;
  setMeta: (key: string, value: string | null) => Promise<unknown>;
}

export const narrativeCacheKey = (athleteId: string) => `narratives:${athleteId}`;

/** The athlete's narratives, cached so the approved summary can be read without a network. */
export async function loadNarratives(
  fetch: () => Promise<Narrative[]>,
  store: MetaStore,
  athleteId: string,
): Promise<{ items: Narrative[]; offline: boolean }> {
  try {
    const items = await fetch();
    await store.setMeta(narrativeCacheKey(athleteId), JSON.stringify(items));
    return { items, offline: false };
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    const raw = await store.getMeta(narrativeCacheKey(athleteId));
    return { items: raw ? (JSON.parse(raw) as Narrative[]) : [], offline: true };
  }
}

/**
 * What the phone shows: the latest approved summary in the reader's language (else any language), and for
 * a reviewer the newest draft still waiting for a decision.
 */
export function summaryToShow(items: readonly Narrative[], lang: 'en' | 'hi') {
  const approved = items
    .filter((n) => n.status === 'approved')
    .sort((a, b) => (b.approvedAt ?? '').localeCompare(a.approvedAt ?? ''));
  const shown = approved.find((n) => n.lang === lang) ?? approved[0] ?? null;
  const draft =
    [...items]
      .filter((n) => n.status === 'draft')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  return { shown, draft };
}
