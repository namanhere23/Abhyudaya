import { addDays, isoDate } from '../time';
import { weekStart } from '../training/load';
import type { DailyPoint, WearableContext } from './index';

type Pair = { date: string; sleep: number; mark: number };
interface Protocol {
  code: string;
  version: string;
  method: string;
  unit: string;
  tests: number;
  pairs: Pair[];
}
function ranks(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b),
    ranks = new Map<number, number>();
  for (let start = 0; start < sorted.length;) {
    let end = start + 1;
    while (end < sorted.length && sorted[end] === sorted[start]) end++;
    ranks.set(sorted[start]!, (start + 1 + end) / 2);
    start = end;
  }
  return values.map((x) => ranks.get(x)!);
}
function spearman(pairs: Pair[]) {
  const x = ranks(pairs.map((p) => p.sleep)),
    y = ranks(pairs.map((p) => p.mark)),
    mean = (pairs.length + 1) / 2;
  let xx = 0,
    yy = 0,
    xy = 0;
  for (let i = 0; i < x.length; i++) {
    const a = x[i]! - mean,
      b = y[i]! - mean;
    xx += a * a;
    yy += b * b;
    xy += a * b;
  }
  return xx && yy ? xy / Math.sqrt(xx * yy) : null;
}
/** Date-only sources cannot establish the order of same-day sleep and tests. Pair the previous complete calendar day. */
export function sleepComparisons(
  points: DailyPoint[],
  assessments: WearableContext['assessments'],
  gate: { pairs: number; weeks: number },
) {
  const sleep = new Map(
    points.filter((p) => p.metric === 'sleepMinutes' && p.value !== null).map((p) => [p.date, p.value!]),
  );
  const groups = new Map<string, Protocol>();
  for (const { code, version, unit, method, date, value } of assessments) {
    const key = JSON.stringify([code, version, method, unit]),
      group = groups.get(key) ?? { code, version, method, unit, tests: 0, pairs: [] };
    group.tests++;
    const minutes = sleep.get(isoDate(addDays(new Date(date), -1)));
    if (minutes !== undefined && value !== null) group.pairs.push({ date, sleep: minutes, mark: value });
    groups.set(key, group);
  }
  return [...groups.values()].map((g) => {
    const weeks = new Set(g.pairs.map((p) => weekStart(p.date)));
    const eligible = g.pairs.length >= gate.pairs && weeks.size >= gate.weeks;
    const coefficient = eligible ? spearman(g.pairs) : null;
    const sensitivity =
      coefficient === null
        ? []
        : [...weeks].map((w) => spearman(g.pairs.filter((p) => weekStart(p.date) !== w)));
    return {
      ...g,
      weeks: weeks.size,
      coefficient: sensitivity.includes(null) ? null : coefficient,
      sensitivity:
        sensitivity.length && sensitivity.every((v) => v !== null)
          ? [Math.min(...sensitivity), Math.max(...sensitivity)]
          : null,
    };
  });
}
