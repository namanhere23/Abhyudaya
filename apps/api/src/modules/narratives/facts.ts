import { formatKpi, type KnownIdentifier } from '@khel/core';
import { periodLabel, translate, type Lang } from '@khel/i18n';
import type { DashboardSummary } from '../dashboards/service';
import type { AthleteFacts } from '../reports/athlete-facts';

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
const pick = (lang: Lang, en: string | null, hi: string | null) => (lang === 'hi' && hi ? hi : en) ?? '';

/** What an athlete summary is written from: plain values in the reader's language (FR-NAR-01). */
export interface AthleteNarrativeFacts {
  athlete: string;
  sport: string | null;
  institution: string | null;
  period: string;
  status: string | null;
  attendance: { sessions: number; rate: number | null };
  metrics: { name: string; score: number }[];
  results: { count: number; latest: { test: string; value: number; unit: string; date: string }[] };
}

export function athleteNarrativeFacts(f: AthleteFacts, periodKey: string, lang: Lang): AthleteNarrativeFacts {
  const marked = f.attendance.attended + f.attendance.unexcused;
  return {
    athlete: pick(lang, f.profile.name, f.profile.nameHi),
    sport: pick(lang, f.profile.sport, f.profile.sportHi) || null,
    institution: pick(lang, f.profile.institution, f.profile.institutionHi) || null,
    period: periodLabel(lang, periodKey),
    status: f.status ? translate(lang, `status.${f.status.status}`) : null,
    attendance: {
      sessions: f.attendance.total,
      rate: marked ? round(f.attendance.attended / marked, 3) : null,
    },
    metrics: f.metrics.map((m) => ({ name: pick(lang, m.nameEn, m.nameHi), score: round(m.score, 1) })),
    results: {
      count: f.results.length,
      latest: f.results
        .slice(-5)
        .reverse()
        .map((r) => ({
          test: pick(lang, r.nameEn, r.nameHi),
          value: round(r.value, 2),
          unit: r.unit,
          date: r.on,
        })),
    },
  };
}

/** Every name and ID in an athlete's facts, in both scripts, for the pseudonymiser. */
export function athleteIdentifiers(f: AthleteFacts): KnownIdentifier[] {
  return [
    { kind: 'athlete', value: f.profile.name },
    { kind: 'athlete', value: f.profile.nameHi },
    { kind: 'id', value: f.profile.humanId },
    { kind: 'institution', value: f.profile.institution },
    { kind: 'institution', value: f.profile.institutionHi },
    ...f.coaches.flatMap((c) => [
      { kind: 'coach', value: c.name },
      { kind: 'coach', value: c.nameHi },
    ]),
  ];
}

/** What a report narrative is written from: the dashboard's KPIs, deadlines and pipeline for the node. */
export interface ReportNarrativeFacts {
  place: string;
  period: string;
  athletes: number | null;
  kpis: { name: string; unit: string; value: number | null; previous: number | null }[];
  deadlines: DashboardSummary['deadlines'];
  pipeline: Pick<DashboardSummary['pipeline'], 'signals' | 'nominated' | 'selected'>;
}

export function reportNarrativeFacts(s: DashboardSummary, lang: Lang): ReportNarrativeFacts {
  return {
    place: pick(lang, s.node.name, s.node.nameHi),
    period: periodLabel(lang, s.period.key),
    athletes: s.kpis.find((k) => k.code === 'athletes_active')?.value ?? null,
    kpis: s.kpis
      .filter((k) => k.code !== 'athletes_active' && k.value !== null)
      .map((k) => ({
        name: pick(lang, k.nameEn, k.nameHi),
        unit: k.unit,
        value: k.value,
        previous: k.previous,
      })),
    deadlines: s.deadlines,
    pipeline: { signals: s.pipeline.signals, nominated: s.pipeline.nominated, selected: s.pipeline.selected },
  };
}

export const reportIdentifiers = (s: DashboardSummary): KnownIdentifier[] => [
  { kind: s.node.level, value: s.node.name },
  { kind: s.node.level, value: s.node.nameHi },
];

/* ------------------------------------ templates ------------------------------------ */

const T = (lang: Lang, key: string, params: Record<string, string | number> = {}) =>
  translate(lang, `narrative.template.${key}`, params);

/** The deterministic athlete summary: used when no AI writer is set up or its draft fails a check. */
export function athleteTemplate(f: AthleteNarrativeFacts, lang: Lang): string {
  const out: string[] = [];
  out.push(
    f.attendance.sessions && f.attendance.rate !== null
      ? T(lang, 'athlete.attendance', {
          name: f.athlete,
          period: f.period,
          rate: Math.round(f.attendance.rate * 100),
          sessions: f.attendance.sessions,
        })
      : T(lang, 'athlete.noSessions', { name: f.athlete, period: f.period }),
  );
  if (f.status) out.push(T(lang, 'athlete.status', { status: f.status }));
  if (f.metrics.length >= 2) {
    const sorted = [...f.metrics].sort((a, b) => b.score - a.score);
    const best = sorted[0]!;
    const worst = sorted.at(-1)!;
    out.push(T(lang, 'athlete.strength', { metric: best.name, score: best.score }));
    if (worst.score < best.score)
      out.push(T(lang, 'athlete.focus', { metric: worst.name, score: worst.score }));
  }
  const latest = f.results.latest[0];
  out.push(
    latest
      ? T(lang, 'athlete.results', {
          count: f.results.count,
          test: latest.test,
          value: latest.value,
          unit: latest.unit,
        })
      : T(lang, 'athlete.noResults'),
  );
  return out.join(' ');
}

/** The deterministic report narrative, figures formatted as on the dashboard. */
export function reportTemplate(f: ReportNarrativeFacts, lang: Lang): string {
  const out: string[] = [];
  if (f.athletes !== null)
    out.push(
      T(lang, 'report.athletes', {
        period: f.period,
        place: f.place,
        athletes: formatKpi('count', f.athletes),
      }),
    );
  for (const k of f.kpis)
    out.push(
      k.previous === null
        ? T(lang, 'report.kpiNoPrevious', { name: k.name, value: formatKpi(k.unit, k.value) })
        : T(lang, 'report.kpi', {
            name: k.name,
            value: formatKpi(k.unit, k.value),
            previous: formatKpi(k.unit, k.previous),
          }),
    );
  if (f.deadlines.closed || f.deadlines.overdue) out.push(T(lang, 'report.deadlines', { ...f.deadlines }));
  if (f.pipeline.signals) out.push(T(lang, 'report.pipeline', { ...f.pipeline }));
  return out.join(' ');
}
