import type { Direction } from '../scoring/attempts';

/** The category a board compares within: never across sports, age categories or sexes (P16-T03). */
export interface BoardCategory {
  sportId: string;
  ageCategory: string;
  sex: string;
}

/** A result or score that may enter a board, with what the fairness rules need to know about it. */
export interface BoardCandidate extends BoardCategory {
  status?: 'valid' | 'absent' | 'injured' | 'invalid';
  superseded?: boolean;
  exceptional?: boolean;
  verification?: string;
}

/**
 * Whether a candidate may enter a board: same sport, age category and sex as the board; a valid, current
 * measurement; on a verified-only board, verified; and an exceptional result only once verified.
 */
export function eligibleForBoard(c: BoardCandidate, board: BoardCategory, verifiedOnly: boolean): boolean {
  if (c.sportId !== board.sportId || c.ageCategory !== board.ageCategory || c.sex !== board.sex) return false;
  if (c.status !== undefined && c.status !== 'valid') return false;
  if (c.superseded) return false;
  const verified = c.verification === 'verified';
  if (verifiedOnly && c.verification !== undefined && !verified) return false;
  if (c.exceptional && !verified) return false;
  return true;
}

export interface Ranked<T> {
  rank: number;
  tied: boolean;
  entry: T;
}

/**
 * Standard competition ranking ("1, 1, 3"): equal values share a rank, the next rank skips. Values are
 * compared after rounding to `decimals`, the precision they are shown at, so a tie that looks equal is one.
 */
export function rankEntries<T extends { value: number }>(
  entries: readonly T[],
  direction: Direction,
  decimals = 2,
): Ranked<T>[] {
  const f = 10 ** decimals;
  const key = (v: number) => Math.round(v * f);
  const sorted = [...entries].sort((a, b) => (direction === 'lower' ? a.value - b.value : b.value - a.value));
  const counts = new Map<number, number>();
  for (const e of sorted) counts.set(key(e.value), (counts.get(key(e.value)) ?? 0) + 1);
  const out: Ranked<T>[] = [];
  sorted.forEach((entry, i) => {
    const prev = out[i - 1];
    const rank = prev && key(prev.entry.value) === key(entry.value) ? prev.rank : i + 1;
    out.push({ rank, tied: counts.get(key(entry.value))! > 1, entry });
  });
  return out;
}

/** "Asha V.": first name and initial of the rest, for athlete-facing boards (config `athlete_name_display`). */
export function initialsName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts[0]} ${parts
    .slice(1)
    .map((p) => `${[...p][0]}.`)
    .join(' ')}`;
}

/** Share (0–100) of the others in the category the athlete is better than; ties count half. */
export function percentileRank(
  value: number,
  others: readonly number[],
  direction: Direction,
): number | null {
  if (!others.length) return null;
  let below = 0;
  for (const o of others) {
    if (o === value) below += 0.5;
    else if (direction === 'lower' ? value < o : value > o) below += 1;
  }
  return Math.round((below / others.length) * 1000) / 10;
}

/**
 * How far a value is from a target such as a record or benchmark, in the direction that counts: the gap
 * still to close (0 when reached), rounded to the test's decimals.
 */
export function distanceTo(
  value: number,
  target: number,
  direction: Direction,
  decimals: number,
): { gap: number; reached: boolean } {
  const raw = direction === 'lower' ? value - target : target - value;
  const f = 10 ** decimals;
  const gap = Math.round(Math.max(0, raw) * f) / f;
  return { gap, reached: raw <= 0 };
}
