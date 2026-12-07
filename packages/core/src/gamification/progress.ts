import type { AttendanceStatus } from '../codes';
import type { Direction } from '../scoring/attempts';
import { UNEXCUSED } from '../training/attendance';

export interface TimedValue {
  id: string;
  value: number;
  on: string;
}

export interface PersonalRecordEvent {
  resultId: string;
  value: number;
  /** The record it beat; null for the first result, which sets the baseline. */
  previous: number | null;
  setOn: string;
}

/**
 * Personal records of one athlete in one test, oldest first (P16-T02). For timed tests a lower value is
 * better. Equalling the record is not a new record. The first result sets the baseline (previous = null).
 */
export function personalRecords(results: readonly TimedValue[], direction: Direction): PersonalRecordEvent[] {
  const sorted = [...results].sort((a, b) => a.on.localeCompare(b.on) || a.id.localeCompare(b.id));
  const better = (a: number, b: number) => (direction === 'lower' ? a < b : a > b);
  const out: PersonalRecordEvent[] = [];
  let best: number | null = null;
  for (const r of sorted) {
    if (best === null || better(r.value, best)) {
      out.push({ resultId: r.id, value: r.value, previous: best, setOn: r.on });
      best = r.value;
    }
  }
  return out;
}

export interface LevelDefinition {
  level: number;
  nameEn: string;
  nameHi: string;
  minXp: number;
}

export interface LevelStanding {
  level: number;
  nameEn: string;
  nameHi: string;
  xp: number;
  minXp: number;
  /** XP at which the next level starts; null at the top level. */
  nextMinXp: number | null;
  nextNameEn: string | null;
  nextNameHi: string | null;
  /** 0–1 progress from this level to the next (1 at the top). */
  progress: number;
}

/** The level for an XP total from the configured thresholds (`level_definitions`). */
export function levelFor(xp: number, defs: readonly LevelDefinition[]): LevelStanding {
  const sorted = [...defs].sort((a, b) => a.minXp - b.minXp);
  if (!sorted.length) throw new Error('No level definitions');
  let i = 0;
  while (i + 1 < sorted.length && xp >= sorted[i + 1]!.minXp) i++;
  const cur = sorted[i]!;
  const next = sorted[i + 1] ?? null;
  return {
    level: cur.level,
    nameEn: cur.nameEn,
    nameHi: cur.nameHi,
    xp,
    minXp: cur.minXp,
    nextMinXp: next?.minXp ?? null,
    nextNameEn: next?.nameEn ?? null,
    nextNameHi: next?.nameHi ?? null,
    progress: next ? Math.max(0, Math.min(1, (xp - cur.minXp) / (next.minXp - cur.minXp))) : 1,
  };
}

/**
 * Improvement streak: the number of most recent progress cycles in a row whose composite progress c was at
 * least `threshold` (c = 0 is "as expected for age and starting level"), and the best run ever.
 * Cycles are given oldest first.
 */
export function improvementStreak(
  cs: readonly number[],
  threshold: number,
): { current: number; best: number } {
  let run = 0;
  let best = 0;
  for (const c of cs) {
    run = c >= threshold ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current: run, best };
}

/**
 * Attendance streak over marks oldest first: being present extends it, an unexcused absence breaks it,
 * and an excused one (leave, illness, competition …) neither extends nor breaks it — the same split the
 * absence alerts use (FR-TRN-05).
 */
export function attendanceStreak(statuses: readonly AttendanceStatus[]): { current: number; best: number } {
  let run = 0;
  let best = 0;
  for (const s of statuses) {
    if (s === 'present') run++;
    else if (UNEXCUSED.includes(s)) run = 0;
    best = Math.max(best, run);
  }
  return { current: run, best };
}
