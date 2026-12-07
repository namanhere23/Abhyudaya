import {
  ApiError,
  NetworkError,
  type BadgeView,
  type Board,
  type BoardDefinition,
  type GamInsights,
  type GamProfile,
  type GamSubject,
  type RecordGap,
} from '@khel/api-client';

/** Meta key under which the phone keeps the last achievements, for reading offline. */
export const ACHIEVEMENTS_CACHE_KEY = 'achievements';

export interface AchievementsData {
  me: { subjectType: GamSubject; subjectId: string };
  profile: GamProfile;
  insights: GamInsights | null;
  board: Board | null;
}

export interface AchievementsResult {
  data: AchievementsData | null;
  fetchedAt: string | null;
  offline: boolean;
  /** The signed-in user is neither an athlete nor a coach: they have no hub of their own. */
  notSubject: boolean;
}

interface Source {
  me: () => Promise<{ subjectType: GamSubject; subjectId: string }>;
  profile: (type: GamSubject, id: string) => Promise<GamProfile>;
  insights: (athleteId: string) => Promise<GamInsights>;
  boards: () => Promise<{ boards: BoardDefinition[] }>;
  board: (code: string) => Promise<Board>;
}
interface MetaStore {
  getMeta: (key: string) => Promise<string | null>;
  setMeta: (key: string, value: string | null) => Promise<unknown>;
}

/**
 * The signed-in athlete's or coach's achievements: profile, record insights and their place on the first
 * board of their kind. Each successful load is cached so the screen can be read without a network.
 */
export async function loadAchievements(
  source: Source,
  store: MetaStore,
  now = new Date(),
): Promise<AchievementsResult> {
  try {
    let me: AchievementsData['me'];
    try {
      me = await source.me();
    } catch (e) {
      if (e instanceof ApiError && e.status === 404)
        return { data: null, fetchedAt: null, offline: false, notSubject: true };
      throw e;
    }
    const profile = await source.profile(me.subjectType, me.subjectId);
    const insights = me.subjectType === 'athlete' ? await source.insights(me.subjectId) : null;
    const first = (await source.boards()).boards.find((b) => b.subjectType === me.subjectType);
    // A board the athlete cannot open yet (no sport enrolment) is simply not shown.
    const board = first
      ? await source.board(first.code).catch((e: unknown) => {
          if (e instanceof ApiError) return null;
          throw e;
        })
      : null;
    const data = { me, profile, insights, board };
    const fetchedAt = now.toISOString();
    await store.setMeta(ACHIEVEMENTS_CACHE_KEY, JSON.stringify({ fetchedAt, data }));
    return { data, fetchedAt, offline: false, notSubject: false };
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    const raw = await store.getMeta(ACHIEVEMENTS_CACHE_KEY);
    if (!raw) return { data: null, fetchedAt: null, offline: true, notSubject: false };
    const cached = JSON.parse(raw) as { fetchedAt: string; data: AchievementsData };
    return { data: cached.data, fetchedAt: cached.fetchedAt, offline: true, notSubject: false };
  }
}

/** The most recent badges earned and the locked badges closest to being earned. */
export function badgeSummary(p: GamProfile, n = 3) {
  const earned = p.badges.filter((b) => b.earned);
  const share = (b: BadgeView) => (b.progress ? b.progress.current / b.progress.target : 0);
  return {
    earned: earned.length,
    total: p.badges.length,
    recent: [...earned]
      .sort((a, b) => (b.lastAwardedAt ?? '').localeCompare(a.lastAwardedAt ?? ''))
      .slice(0, n),
    closest: p.badges
      .filter((b) => !b.earned && b.progress && b.progress.current < b.progress.target)
      .sort((a, b) => share(b) - share(a))
      .slice(0, n),
  };
}

/** The viewer's own place on a board, or null when hidden or not ranked. */
export function boardPlace(b: Board | null): { rank: number; count: number; value: number } | null {
  if (!b || b.hidden) return null;
  const own = b.entries.find((e) => e.isSelf) ?? b.self;
  return own ? { rank: own.rank, count: b.participants, value: own.value } : null;
}

/** Which wording a record line takes: the server decides held and reached; the phone only words it. */
export function recordKey(r: RecordGap): 'held' | 'reached' | 'gap' | 'gapNoHolder' {
  if (r.held) return 'held';
  if (r.reached) return 'reached';
  return r.holderName ? 'gap' : 'gapNoHolder';
}
