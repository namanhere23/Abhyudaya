/** Reporting periods for dashboards and reports (FR-DSH-03, FR-DSH-04): calendar months and quarters. */
export type PeriodKind = 'month' | 'quarter';

export interface Period {
  kind: PeriodKind;
  /** "2026-11" for a month, "2026-Q3" for a quarter. */
  key: string;
  /** First day, ISO date. */
  from: string;
  /** Last day, ISO date. */
  to: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

function build(kind: PeriodKind, y: number, firstMonth: number): Period {
  const months = kind === 'month' ? 1 : 3;
  const endMonth = firstMonth + months - 1;
  return {
    kind,
    key: kind === 'month' ? `${y}-${pad(firstMonth)}` : `${y}-Q${(firstMonth + 2) / 3}`,
    from: `${y}-${pad(firstMonth)}-01`,
    to: `${y}-${pad(endMonth)}-${pad(lastDay(y, endMonth))}`,
  };
}

/** The month or quarter containing an ISO date. */
export function periodOf(kind: PeriodKind, iso: string): Period {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  return build(kind, y, kind === 'month' ? m : Math.floor((m - 1) / 3) * 3 + 1);
}

/** A period from its key ("2026-11", "2026-Q3"); null when the key is not one. */
export function parsePeriod(key: string): Period | null {
  const q = /^(\d{4})-Q([1-4])$/.exec(key);
  if (q) return build('quarter', Number(q[1]), (Number(q[2]) - 1) * 3 + 1);
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
  if (m) return build('month', Number(m[1]), Number(m[2]));
  return null;
}

/** The period before (or `steps` before) a period. */
export function previousPeriod(p: Period, steps = 1): Period {
  const months = (p.kind === 'month' ? 1 : 3) * steps;
  const d = new Date(`${p.from}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  return periodOf(p.kind, d.toISOString().slice(0, 10));
}

/** The last complete period before an ISO date: what a scheduled report covers. */
export function lastCompletePeriod(kind: PeriodKind, iso: string): Period {
  return previousPeriod(periodOf(kind, iso));
}

/** The `count` periods ending with `p`, oldest first (for trends). */
export function periodSeries(p: Period, count: number): Period[] {
  return Array.from({ length: count }, (_, i) => previousPeriod(p, count - 1 - i));
}

/** Clips a period to an "as of" date, so the current month reads up to today. */
export function clipPeriod(p: Period, asOf: string): Period {
  return asOf < p.to ? { ...p, to: asOf < p.from ? p.from : asOf } : p;
}
