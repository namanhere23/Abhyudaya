import { NetworkError, type CoachReview, type ReviewFigures, type ReviewPeriod } from '@khel/api-client';
import { coachNoteInputSchema, coachRequestInputSchema, type CoachRequestType } from '@khel/core';

/** Meta key under which the phone keeps the coach's last review, for reading offline. */
export const COACH_REVIEW_CACHE_KEY = 'coach_review';

export interface MyReviewResult {
  review: CoachReview | null;
  fetchedAt: string | null;
  offline: boolean;
}

interface ReviewSource {
  me: () => Promise<{ coachId: string }>;
  review: (coachId: string) => Promise<CoachReview>;
}
interface MetaStore {
  getMeta: (key: string) => Promise<string | null>;
  setMeta: (key: string, value: string | null) => Promise<unknown>;
}

/**
 * The coach's own review is computed on the server each quarter; each successful load is cached so it can be
 * read without a network. Adding notes and requests needs a connection.
 */
export async function loadMyReview(
  source: ReviewSource,
  store: MetaStore,
  now = new Date(),
): Promise<MyReviewResult> {
  try {
    const { coachId } = await source.me();
    const review = await source.review(coachId);
    const fetchedAt = now.toISOString();
    await store.setMeta(COACH_REVIEW_CACHE_KEY, JSON.stringify({ fetchedAt, review }));
    return { review, fetchedAt, offline: false };
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    const raw = await store.getMeta(COACH_REVIEW_CACHE_KEY);
    if (!raw) return { review: null, fetchedAt: null, offline: true };
    const cached = JSON.parse(raw) as { fetchedAt: string; review: CoachReview };
    return { review: cached.review, fetchedAt: cached.fetchedAt, offline: true };
  }
}

/** The rows of the most recent period (one per sport). Periods arrive newest first. */
export function latestPeriods(review: CoachReview | null): ReviewPeriod[] {
  const latest = review?.periods[0]?.periodEnd;
  return latest ? review!.periods.filter((p) => p.periodEnd === latest) : [];
}

const signed = (v: number | null) => (v === null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(2)}`);

/** "+0.21 (+0.06 to +0.37)": an estimate is never shown without its range; null when hidden. */
export function rangeText(f: ReviewFigures | null): string | null {
  if (!f || f.estimate === null) return null;
  return `${signed(f.estimate)} (${signed(f.lower)} to ${signed(f.upper)})`;
}

/** A context note ready to send, validated with the API's own schema. */
export function noteFor(
  text: string,
  periodEnd: string | null,
): { ok: true; body: { text: string; periodEnd?: string } } | { ok: false } {
  const parsed = coachNoteInputSchema.safeParse({ text: text.trim(), ...(periodEnd ? { periodEnd } : {}) });
  return parsed.success ? { ok: true, body: parsed.data } : { ok: false };
}

/** A request ready to send, validated with the API's own schema. */
export function requestFor(
  type: CoachRequestType,
  justification: string,
): { ok: true; body: { type: CoachRequestType; justification: string } } | { ok: false } {
  const parsed = coachRequestInputSchema.safeParse({ type, justification: justification.trim() });
  return parsed.success ? { ok: true, body: parsed.data } : { ok: false };
}
