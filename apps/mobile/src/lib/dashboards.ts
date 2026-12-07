import { NetworkError, type DashboardSummary, type NodeLevel, type SummaryQuery } from '@khel/api-client';
import { formatKpi, formatKpiChange } from '@khel/core';

/** Meta key prefix under which the phone keeps the last summary of each node, for reading offline. */
export const DASHBOARD_CACHE_PREFIX = 'dashboard_summary';

export interface SummaryResult {
  summary: DashboardSummary | null;
  fetchedAt: string | null;
  offline: boolean;
}

interface MetaStore {
  getMeta: (key: string) => Promise<string | null>;
  setMeta: (key: string, value: string | null) => Promise<unknown>;
}

/** One cache entry per node and period; the user's own node (no level) has its own key. */
export const cacheKey = (q: SummaryQuery) =>
  `${DASHBOARD_CACHE_PREFIX}:${q.level ?? 'own'}:${q.id ?? ''}:${q.period ?? ''}`;

/**
 * The dashboard summary for a node (P17). Each successful load is cached so the last figures can be read
 * without a network; any other error is the caller's to show.
 */
export async function loadSummary(
  fetch: (q: SummaryQuery) => Promise<DashboardSummary>,
  store: MetaStore,
  q: SummaryQuery,
  now = new Date(),
): Promise<SummaryResult> {
  try {
    const summary = await fetch(q);
    const fetchedAt = now.toISOString();
    await store.setMeta(cacheKey(q), JSON.stringify({ fetchedAt, summary }));
    return { summary, fetchedAt, offline: false };
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    const raw = await store.getMeta(cacheKey(q));
    if (!raw) return { summary: null, fetchedAt: null, offline: true };
    const cached = JSON.parse(raw) as { fetchedAt: string; summary: DashboardSummary };
    return { summary: cached.summary, fetchedAt: cached.fetchedAt, offline: true };
  }
}

export interface KpiLine {
  code: string;
  name: string;
  value: string;
  change: string | undefined;
  previous: string | null;
  trend: 'better' | 'worse' | 'same' | null;
}

/** KPI tiles as display lines in the reader's language, formatted exactly as on the web. */
export function kpiLines(s: DashboardSummary, lang: 'en' | 'hi'): KpiLine[] {
  return s.kpis.map((k) => ({
    code: k.code,
    name: lang === 'hi' && k.nameHi ? k.nameHi : k.nameEn,
    value: formatKpi(k.unit, k.value),
    change: formatKpiChange(k.unit, k.change),
    previous: k.previous === null ? null : formatKpi(k.unit, k.previous),
    trend: k.trend,
  }));
}

export interface ChildLine {
  id: string;
  name: string;
  athletes: number;
  /** Share of athletes with a status who are stalled or declining, as "12%", or "—". */
  stalled: string;
  coverage: string;
  /** Where tapping the row goes: a dashboard one level down, or the athlete's profile. */
  target: { kind: 'node'; level: NodeLevel; id: string } | { kind: 'athlete'; id: string };
}

/** The units one level down, worst stalled share first so problems surface on a small screen. */
export function childLines(s: DashboardSummary, lang: 'en' | 'hi'): ChildLine[] {
  const rate = (c: DashboardSummary['children'][number]) => (c.withStatus ? c.stalled / c.withStatus : -1);
  return [...s.children]
    .sort((a, b) => rate(b) - rate(a) || a.name.localeCompare(b.name))
    .map((c) => ({
      id: c.id,
      name: lang === 'hi' && c.nameHi ? c.nameHi : c.name,
      athletes: c.athletes,
      stalled: c.withStatus ? formatKpi('percent', c.stalled / c.withStatus) : '—',
      coverage: formatKpi('percent', c.testCoverage),
      target:
        s.childLevel === 'athlete'
          ? { kind: 'athlete', id: c.id }
          : { kind: 'node', level: s.childLevel, id: c.id },
    }));
}
