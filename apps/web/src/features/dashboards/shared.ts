import type { TFunction } from 'i18next';
import { istToday, periodOf, periodSeries, previousPeriod, type Period } from '@khel/core';
import type { KpiTile, NodeLevel } from '@khel/api-client';
import { fmtNumber } from '../../lib/format';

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

export function periodLabel(p: Pick<Period, 'kind' | 'key'>, lang: 'en' | 'hi', t: TFunction): string {
  if (p.kind === 'quarter') {
    const [year, q] = p.key.split('-Q');
    return t('dash.quarterLabel', { q, year });
  }
  const d = new Date(`${p.key}-01T00:00:00Z`);
  return new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

export const lastMonth = (today = istToday()) => previousPeriod(periodOf('month', today));

/** A KPI value in its unit: shares as whole percentages, counts with Indian grouping. */
export function kpiValue(unit: string, v: number | null): string {
  if (v === null) return '—';
  if (unit === 'percent') return `${Math.round(v * 100)}%`;
  return fmtNumber(v, unit === 'count' ? 0 : unit === 'score' ? 1 : 0);
}

export function kpiDelta(k: KpiTile): string | undefined {
  if (k.change === null) return undefined;
  const sign = k.change > 0 ? '+' : k.change < 0 ? '−' : '±';
  const abs = Math.abs(k.change);
  if (k.unit === 'percent') return `${sign}${Math.round(abs * 100)} pt`;
  return `${sign}${fmtNumber(abs, k.unit === 'count' ? 0 : 1)}`;
}

export const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`;
/** Percentage for charts (one decimal), or null. */
export const pct1 = (v: number | null | undefined) =>
  v === null || v === undefined ? null : Math.round(v * 1000) / 10;
