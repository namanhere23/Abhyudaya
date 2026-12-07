import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError, type BadgeView, type Board, type GamProfile } from '@khel/api-client';
import {
  ACHIEVEMENTS_CACHE_KEY,
  badgeSummary,
  boardPlace,
  loadAchievements,
  recordKey,
} from './gamification';

const badge = (code: string, over: Partial<BadgeView> = {}) =>
  ({ code, earned: false, lastAwardedAt: null, progress: null, ...over }) as BadgeView;
const profile = {
  subjectType: 'athlete',
  subjectId: 'a1',
  badges: [
    badge('A', { earned: true, lastAwardedAt: '2026-10-01T00:00:00Z' }),
    badge('B', { earned: true, lastAwardedAt: '2026-11-01T00:00:00Z' }),
    badge('C', { progress: { current: 9, target: 10 } }),
    badge('D', { progress: { current: 2, target: 10 } }),
    badge('E'),
  ],
} as GamProfile;
const board = (over: Partial<Board> = {}) =>
  ({ hidden: false, participants: 9, entries: [], self: null, ...over }) as Board;

function memoryStore() {
  const m = new Map<string, string | null>();
  return {
    getMeta: async (k: string) => m.get(k) ?? null,
    setMeta: async (k: string, v: string | null) => void m.set(k, v),
    m,
  };
}

const source = (over: Partial<Parameters<typeof loadAchievements>[0]> = {}) => ({
  me: async () => ({ subjectType: 'athlete' as const, subjectId: 'a1' }),
  profile: async () => profile,
  insights: async () => ({
    athleteId: 'a1',
    ageCategory: 'U16',
    sex: 'F',
    seasonStart: '2026-04-01',
    tests: [],
  }),
  boards: async () => ({
    boards: [
      { code: 'COACH_XP', subjectType: 'coach' },
      { code: 'ATH_XP', subjectType: 'athlete' },
    ] as never,
  }),
  board: async (code: string) => board({ definition: { code } as never }),
  ...over,
});

describe('achievements on the phone (P16-T07)', () => {
  it("loads the athlete's hub with the first athlete board and caches it", async () => {
    const store = memoryStore();
    const r = await loadAchievements(source(), store, new Date('2026-12-07T05:00:00Z'));
    expect(r.offline).toBe(false);
    expect(r.data!.board!.definition.code).toBe('ATH_XP');
    expect(r.data!.insights).not.toBeNull();
    expect(JSON.parse(store.m.get(ACHIEVEMENTS_CACHE_KEY)!).fetchedAt).toBe('2026-12-07T05:00:00.000Z');
  });

  it('falls back to the cache offline, and says when someone has no hub of their own', async () => {
    const store = memoryStore();
    await loadAchievements(source(), store);
    const offline = await loadAchievements(
      source({ me: async () => Promise.reject(new NetworkError('offline')) }),
      store,
    );
    expect(offline.offline).toBe(true);
    expect(offline.data!.profile.subjectId).toBe('a1');
    const official = await loadAchievements(
      source({ me: async () => Promise.reject(new ApiError(404, null)) }),
      memoryStore(),
    );
    expect(official).toMatchObject({ notSubject: true, data: null });
    const blocked = await loadAchievements(
      source({ board: async () => Promise.reject(new ApiError(422, null)) }),
      memoryStore(),
    );
    expect(blocked.data!.board).toBeNull();
  });

  it('summarises recent badges and the locked ones closest to being earned', () => {
    const s = badgeSummary(profile, 2);
    expect(s).toMatchObject({ earned: 2, total: 5 });
    expect(s.recent.map((b) => b.code)).toEqual(['B', 'A']);
    expect(s.closest.map((b) => b.code)).toEqual(['C', 'D']);
  });

  it("finds the viewer's place on a board unless the board is hidden", () => {
    const self = { rank: 4, isSelf: true, value: 610 } as Board['entries'][number];
    expect(boardPlace(board({ entries: [self] }))).toEqual({ rank: 4, count: 9, value: 610 });
    expect(boardPlace(board({ self }))).toEqual({ rank: 4, count: 9, value: 610 });
    expect(boardPlace(board({ hidden: true, entries: [self] }))).toBeNull();
    expect(boardPlace(null)).toBeNull();
    expect(recordKey({ held: true, reached: true, holderName: null } as never)).toBe('held');
    expect(recordKey({ held: false, reached: false, holderName: 'Priya S.' } as never)).toBe('gap');
    expect(recordKey({ held: false, reached: false, holderName: null } as never)).toBe('gapNoHolder');
  });
});
