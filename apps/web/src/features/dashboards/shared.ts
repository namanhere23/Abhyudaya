import { periodLabel as sharedPeriodLabel } from '@khel/i18n';
import {
  formatKpi,
  formatKpiChange,
  istToday,
  periodOf,
  periodSeries,
  previousPeriod,
  type Period,
} from '@khel/core';
import type { KpiTile, NodeLevel } from '@khel/api-client';

/** A shareable dashboard address: level, node and period live in the URL (FR-DSH-07). */
export function dashboardUrl(level: NodeLevel, id: string | null, period?: string): string {
  const q = new URLSearchParams({ level });
  if (id) q.set('id', id);
  if (period) q.set('period', period);
  return `/dashboard?${q.toString()}`;
}

/** Months and quarters a user can pick: this one and the ones before it. */
export function periodOptions(today = istToday(), months = 12, quarters = 6): Period[] {
  const m = periodSeries(periodOf('month', today), months).reverse();
  const q = periodSeries(periodOf('quarter', today), quarters).reverse();
  return [...m, ...q];
}

export function periodLabel(p: Pick<Period, 'key'>, lang: 'en' | 'hi'): string {
  return sharedPeriodLabel(lang, p.key);
}

export const lastMonth = (today = istToday()) => previousPeriod(periodOf('month', today));

/** A KPI value in its unit (shared with the phone through @khel/core). */
export const kpiValue = (unit: string, v: number | null): string => formatKpi(unit, v);

export const kpiDelta = (k: KpiTile): string | undefined => formatKpiChange(k.unit, k.change);

export const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`;
/** Percentage for charts (one decimal), or null. */
export const pct1 = (v: number | null | undefined) =>
  v === null || v === undefined ? null : Math.round(v * 1000) / 10;
