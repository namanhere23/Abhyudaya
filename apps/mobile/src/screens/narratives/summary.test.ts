import { describe, expect, it } from 'vitest';
import { NetworkError, type Narrative } from '@khel/api-client';
import { loadNarratives, summaryToShow } from './summary';

const n = (over: Partial<Narrative>): Narrative => ({
  id: 'n',
  kind: 'athlete_summary',
  subjectType: 'athlete',
  subjectId: 'a1',
  lang: 'en',
  period: '2026-11',
  text: 'text',
  draftText: null,
  edited: false,
  generator: 'llm',
  model: null,
  grounded: true,
  fallback: null,
  unsupported: [],
  status: 'approved',
  maxWords: 120,
  approvedBy: { name: 'Ravi', nameHi: null },
  approvedAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  ...over,
});

describe('athlete summary on the phone (P18-T02)', () => {
  it('shows the latest approved text in the reader language and the newest pending draft', () => {
    const items = [
      n({ id: 'old', approvedAt: '2026-11-01T00:00:00.000Z' }),
      n({ id: 'new', approvedAt: '2026-12-02T00:00:00.000Z' }),
      n({ id: 'hi', lang: 'hi', approvedAt: '2026-12-03T00:00:00.000Z' }),
      n({ id: 'd1', status: 'draft', approvedAt: null, createdAt: '2026-12-04T00:00:00.000Z' }),
      n({ id: 'd0', status: 'draft', approvedAt: null, createdAt: '2026-12-03T00:00:00.000Z' }),
      n({ id: 'r', status: 'rejected', approvedAt: null }),
    ];
    expect(summaryToShow(items, 'en')).toMatchObject({ shown: { id: 'new' }, draft: { id: 'd1' } });
    expect(summaryToShow(items, 'hi').shown?.id).toBe('hi');
    expect(summaryToShow([n({ id: 'only-hi', lang: 'hi' })], 'en').shown?.id).toBe('only-hi');
    expect(summaryToShow([], 'en')).toEqual({ shown: null, draft: null });
  });

  it('reads the cached list offline', async () => {
    const m = new Map<string, string>();
    const store = {
      getMeta: async (k: string) => m.get(k) ?? null,
      setMeta: async (k: string, v: string | null) => (v === null ? m.delete(k) : m.set(k, v)),
    };
    await loadNarratives(async () => [n({})], store, 'a1');
    const off = await loadNarratives(() => Promise.reject(new NetworkError(null)), store, 'a1');
    expect(off).toMatchObject({ offline: true, items: [{ id: 'n' }] });
    expect((await loadNarratives(() => Promise.reject(new NetworkError(null)), store, 'a2')).items).toEqual(
      [],
    );
  });
});
