import { addDays, isoDate } from '../time';
import { sessionLoad } from '../scoring/attempts';

/** The Monday of the ISO week a date falls in (YYYY-MM-DD). */
export function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7; // Monday = 0
  return isoDate(addDays(d, -offset));
}

export interface LoadPoint {
  weekStart: string;
  load: number;
  sessions: number;
}

/**
 * Weekly training load for the `weeks` weeks ending with the week of `today`, oldest first. Weeks without
 * sessions are included as zero so a chart shows the gap.
 */
export function weeklyLoad(
  sessions: readonly { sessionDate: string; load: number }[],
  weeks: number,
  today: string,
): LoadPoint[] {
  const last = weekStart(today);
  const points: LoadPoint[] = [];
  for (let i = weeks - 1; i >= 0; i--)
    points.push({ weekStart: isoDate(addDays(last, -7 * i)), load: 0, sessions: 0 });
  const byWeek = new Map(points.map((p) => [p.weekStart, p]));
  for (const s of sessions) {
    const p = byWeek.get(weekStart(s.sessionDate));
    if (!p) continue;
    p.load = Math.round((p.load + s.load) * 10) / 10;
    p.sessions++;
  }
  return points;
}

/**
 * An athlete's load for one session: their own RPE when recorded, else the squad's. Only athletes at the
 * session carry its load.
 */
export function athleteSessionLoad(
  mark: { status: string; rpe?: number | null },
  session: { squadRpe: number; actualMinutes: number },
): number {
  if (mark.status !== 'present') return 0;
  return sessionLoad(mark.rpe ?? session.squadRpe, session.actualMinutes);
}
