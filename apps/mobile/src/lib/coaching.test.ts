import { describe, expect, it } from 'vitest';
import { NetworkError, type CoachReview, type ReviewPeriod } from '@khel/api-client';
import {
  COACH_REVIEW_CACHE_KEY,
  latestPeriods,
  loadMyReview,
  noteFor,
  rangeText,
  requestFor,
} from './coaching';

const period = (periodEnd: string, sportId: string): ReviewPeriod =>
  ({
    periodEnd,
    sportId,
    shown: true,
    index: {
      estimate: 0.214,
      lower: -0.06,
      upper: 0.37,
      probabilityAbove: 0.9,
      category: 'above',
      influenceFlipped: false,
    },
  }) as ReviewPeriod;
const review: CoachReview = {
  coachId: 'k1',
  own: true,
  periods: [period('2026-09-30', 's1'), period('2026-09-30', 's2'), period('2026-06-30', 's1')],
  notes: [],
};

function memoryStore() {
  const m = new Map<string, string | null>();
  return {
    getMeta: async (k: string) => m.get(k) ?? null,
    setMeta: async (k: string, v: string | null) => void m.set(k, v),
    m,
  };
}

describe('coach review on the phone', () => {
  it('caches each load and falls back to the cached copy offline', async () => {
    const store = memoryStore();
    const online = await loadMyReview(
      { me: async () => ({ coachId: 'k1' }), review: async () => review },
      store,
      new Date('2026-12-07T04:00:00Z'),
    );
    expect(online).toMatchObject({ offline: false, fetchedAt: '2026-12-07T04:00:00.000Z' });
    expect(store.m.has(COACH_REVIEW_CACHE_KEY)).toBe(true);
    const down = {
      me: async () => {
        throw new NetworkError('offline');
      },
      review: async () => review,
    };
    const offline = await loadMyReview(down, store);
    expect(offline).toEqual({ review, fetchedAt: '2026-12-07T04:00:00.000Z', offline: true });
    expect(await loadMyReview(down, memoryStore())).toEqual({ review: null, fetchedAt: null, offline: true });
  });

  it('does not hide server errors behind the cache', async () => {
    await expect(
      loadMyReview(
        {
          me: async () => {
            throw new Error('Forbidden');
          },
          review: async () => review,
        },
        memoryStore(),
      ),
    ).rejects.toThrow('Forbidden');
  });

  it('shows the latest period per sport and never an estimate without its range', () => {
    expect(latestPeriods(review).map((p) => p.sportId)).toEqual(['s1', 's2']);
    expect(latestPeriods(null)).toEqual([]);
    expect(rangeText(review.periods[0]!.index)).toBe('+0.21 (-0.06 to +0.37)');
    expect(rangeText(null)).toBeNull();
  });

  it('validates notes and requests with the API schemas', () => {
    expect(noteFor('  Track closed  ', '2026-09-30')).toEqual({
      ok: true,
      body: { text: 'Track closed', periodEnd: '2026-09-30' },
    });
    expect(noteFor('ab', null)).toEqual({ ok: false });
    expect(requestFor('assistant', 'Squad of 24 needs help')).toEqual({
      ok: true,
      body: { type: 'assistant', justification: 'Squad of 24 needs help' },
    });
    expect(requestFor('equipment', 'short')).toEqual({ ok: false });
  });
});
