import { addDays, isoDate } from '../time';
import type { DailyPoint } from './index';

/** Compare like weekdays in the last two completed weeks, using only observed pairs. */
export function matchedSleepWeek(
  points: readonly DailyPoint[],
  date: string,
  settings: { days: number; minDays: number },
) {
  if (settings.days < 14) return null;
  const minutes = new Map(
    points.flatMap((p) =>
      p.metric === 'sleepMinutes' && p.value !== null ? [[p.date, p.value] as const] : [],
    ),
  );
  let change = 0,
    days = 0;
  for (let back = 1; back <= 7; back++) {
    const recent = minutes.get(isoDate(addDays(date, -back)));
    const previous = minutes.get(isoDate(addDays(date, -back - 7)));
    if (recent === undefined || previous === undefined) continue;
    change += recent - previous;
    days++;
  }
  return days < Math.ceil((7 * settings.minDays) / settings.days)
    ? null
    : { minutes: Math.round(change / days), days };
}
