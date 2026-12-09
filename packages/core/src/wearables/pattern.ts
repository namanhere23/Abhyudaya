import { addDays, isoDate } from '../time';
import type { DailyPoint } from './index';

/** Compare pulse on complete days with both measurements, grouped by this athlete's own sleep median. */
export function sleepPulsePattern(points: readonly DailyPoint[], asOf: string, minDays: number) {
  const days = new Map<string, { sleep?: number; pulse?: number }>();
  for (const point of points) {
    if (point.date >= asOf || point.value === null) continue;
    const day = days.get(point.date) ?? {};
    if (point.metric === 'sleepMinutes') day.sleep = point.value;
    if (point.metric === 'restingHr') day.pulse = point.value;
    days.set(point.date, day);
  }
  const pairs = [...days.values()].flatMap((day) =>
    day.sleep !== undefined && day.pulse !== undefined ? [{ sleep: day.sleep, pulse: day.pulse }] : [],
  );
  if (pairs.length < minDays || pairs.length < 2) return null;
  const sleeps = pairs.map((p) => p.sleep).sort((a, b) => a - b);
  const boundary =
    (sleeps[Math.floor((sleeps.length - 1) / 2)]! + sleeps[Math.floor(sleeps.length / 2)]!) / 2;
  const shorter = pairs.filter((p) => p.sleep < boundary),
    longer = pairs.filter((p) => p.sleep >= boundary);
  const required = Math.ceil(minDays / 2);
  if (shorter.length < required || longer.length < required) return null;
  const group = (xs: typeof pairs) => ({
    days: xs.length,
    bpm: Math.round((xs.reduce((s, p) => s + p.pulse, 0) / xs.length) * 10) / 10,
  });
  const changes: number[] = [];
  for (const [date, { pulse }] of days) {
    const previous = days.get(isoDate(addDays(date, -1)))?.pulse;
    if (previous !== undefined && pulse !== undefined) changes.push(Math.abs(pulse - previous));
  }
  const dailyChange =
    changes.length >= required
      ? {
          days: changes.length,
          bpm: Math.round((changes.reduce((sum, n) => sum + n, 0) / changes.length) * 10) / 10,
        }
      : null;
  return { boundary, shorter: group(shorter), longer: group(longer), dailyChange };
}
