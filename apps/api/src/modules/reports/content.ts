import { sql } from 'drizzle-orm';
import type { Period } from '@khel/core';
import type { Db } from '@khel/db';
import type { Lang } from '@khel/i18n';
import type { CoachProfile } from '../coaching/profile';
import type { CoachReviews } from '../coaching/reviews';
import type { DashboardService } from '../dashboards/service';
import type { NodeLevel } from '../dashboards/nodes';
import { rowsOf } from '../talent/sql';
import type { AuthUser } from '../../policy/types';
import { athleteFacts } from './athlete-facts';
import { date, labeller, num, pct, right, type ReportDoc, type ReportSection } from './document';

type Summary = Awaited<ReturnType<DashboardService['build']>>;

const STAGES = ['signals', 'watchlist', 'invited', 'nominated', 'selected'] as const;

/** Institution monthly, district monthly and state quarterly reports, from the dashboard summary. */
export function scopeReport(kind: string, s: Summary, lang: Lang): ReportDoc {
  const L = labeller(lang);
  const P = (k: string) => L.both(`reports.pdf.${k}`);
  const C = (k: string) => L.one(`reports.pdf.${k}`);
  const sections: ReportSection[] = [];
  sections.push({
    heading: P('kpis'),
    table: {
      columns: [{ label: C('kpi') }, right(C('value'), 80), right(C('previous'), 90), right(C('change'), 70)],
      rows: s.kpis.map((k) => {
        const digits = k.unit === 'count' ? 0 : 1;
        const f = (v: number | null) => (k.unit === 'percent' ? pct(v) : num(v, digits));
        const change =
          k.change === null
            ? '—'
            : k.unit === 'percent'
              ? `${k.change > 0 ? '+' : ''}${Math.round(k.change * 100)} pt`
              : `${k.change > 0 ? '+' : ''}${num(k.change, digits)}`;
        return [L.name(k.nameEn, k.nameHi), f(k.value), f(k.previous), change];
      }),
    },
  });
  if (s.childLevel !== 'athlete') {
    const inst = s.childLevel === 'institution' || s.childLevel === 'district' || s.childLevel === 'division';
    sections.push({
      heading: L.both(`reports.pdf.children.${s.childLevel}`),
      table: {
        columns: [
          { label: C('name') },
          right(C('athletes'), 55),
          right(C('testCoverage'), 55),
          right(C('attendance'), 65),
          right(C('stalled'), 55),
          right(C('openCases'), 60),
          ...(inst ? [right(C('dqScore'), 55)] : []),
        ],
        rows: s.children.map((c) => [
          L.name(c.name, c.nameHi),
          num(c.athletes),
          pct(c.testCoverage),
          pct(c.attendanceRate),
          c.withStatus ? pct(c.stalled / c.withStatus) : '—',
          num(c.openCases),
          ...(inst ? [num(c.dqScore, 0)] : []),
        ]),
      },
    });
  }
  sections.push({
    heading: P('statusMix'),
    table: {
      columns: [{ label: C('status') }, right(C('count'))],
      rows: Object.entries(s.statusMix).map(([k, n]) => [k === 'none' ? '—' : L.both(`status.${k}`), num(n)]),
    },
  });
  sections.push({
    heading: P('deadlines'),
    lines: [
      [P('closed'), num(s.deadlines.closed)],
      [
        P('onTime'),
        `${num(s.deadlines.onTime)} (${pct(s.deadlines.closed ? s.deadlines.onTime / s.deadlines.closed : null)})`,
      ],
      [P('open'), num(s.deadlines.open)],
      [P('overdue'), num(s.deadlines.overdue)],
    ],
  });
  sections.push({
    heading: P('pipeline'),
    lines: STAGES.map((k) => [L.both(`reports.pdf.stage.${k}`), num(s.pipeline[k])] as [string, string]),
  });
  sections.push({
    heading: P('relativeAge'),
    lines: (['q1', 'q2', 'q3', 'q4'] as const).map(
      (q) => [`${P('quarter')} ${q.slice(1)}`, num(s.relativeAge[q])] as [string, string],
    ),
  });
  sections.push({
    heading: P('metrics'),
    table: {
      columns: [{ label: C('metric') }, right(C('mean')), right(C('n'))],
      rows: s.metrics.map((m) => [L.name(m.nameEn, m.nameHi), num(m.mean, 1), num(m.n)]),
    },
  });
  if (s.institution) {
    const f = s.institution.facilities;
    sections.push({
      heading: P('facilities'),
      lines: [
        [P('facilityIndex'), num(f.index, 0)],
        [P('items'), num(f.items)],
        [P('poor'), num(f.poor)],
        [P('inspectionsDue'), num(f.inspectionsDue)],
        [P('missing'), f.missing.join(', ') || '—'],
        [P('untested'), num(s.institution.untested)],
      ],
    });
    sections.push({
      heading: P('upcomingEvents'),
      table: {
        columns: [{ label: C('event') }, right(C('date'), 80), right(C('state'), 90)],
        rows: s.institution.upcomingEvents.map((e) => [e.name, date(e.on), e.status]),
      },
    });
  }
  return {
    title: L.both(`reports.kind.${kind}`),
    place: s.path.map((p) => L.name(p.name, p.nameHi)).join(' › '),
    period: `${s.period.key} (${date(s.period.from)} – ${date(s.period.to)})`,
    meta: [[P('dataAsOf'), s.dataAsOf ? date(s.dataAsOf.slice(0, 10)) : '—']],
    sections,
    notes: [...(kind === 'institution_monthly' ? [P('proposedLayout')] : []), P('confidential')],
  };
}

/** Athlete progress report (bilingual): profile, latest status and reasons, metric scores, results, attendance. */
export async function athleteReport(
  db: Db,
  athleteId: string,
  period: Period,
  lang: Lang,
): Promise<ReportDoc> {
  const L = labeller(lang);
  const P = (k: string) => L.both(`reports.pdf.${k}`);
  const C = (k: string) => L.one(`reports.pdf.${k}`);
  const {
    profile: a,
    status: st,
    metrics,
    results,
    attendance: at,
  } = await athleteFacts(db, athleteId, period);
  return {
    title: L.both('reports.kind.athlete_progress'),
    place: `${L.name(a.name, a.nameHi)} (${a.humanId})`,
    period: `${period.key} (${date(period.from)} – ${date(period.to)})`,
    meta: [],
    sections: [
      {
        heading: P('profile'),
        lines: [
          [P('humanId'), a.humanId],
          [P('dob'), date(a.dob)],
          [L.both('registry.fields.sex'), L.both(`sex.${a.sex}`)],
          [P('institution'), L.name(a.institution, a.institutionHi)],
          [P('sport'), L.name(a.sport, a.sportHi)],
        ],
      },
      {
        heading: P('status'),
        lines: st
          ? [
              [P('status'), `${L.both(`status.${st.status}`)} (${date(st.cycleEnd)})`],
              [P('reasons'), st.reasons.map((r) => L.one(`analytics.reasons.${r}`)).join('; ') || '—'],
            ]
          : [[P('status'), '—']],
      },
      {
        heading: P('metrics'),
        table: {
          columns: [{ label: C('metric') }, right(C('value')), right(C('band'), 80), right(C('date'), 75)],
          rows: metrics.map((m) => [
            L.name(m.nameEn, m.nameHi),
            num(m.score, 1),
            m.band ?? '—',
            date(m.asOf),
          ]),
        },
      },
      {
        heading: P('results'),
        table: {
          columns: [
            { label: C('test') },
            right(C('result'), 90),
            right(C('date'), 75),
            right(C('state'), 85),
          ],
          rows: results.map((r) => [
            L.name(r.nameEn, r.nameHi),
            `${num(r.value, 2)} ${r.unit}`,
            date(r.on),
            r.verification,
          ]),
        },
      },
      {
        heading: P('attendanceSummary'),
        lines: [
          [P('sessions'), num(at.total)],
          [P('rate'), pct(at.attended + at.unexcused ? at.attended / (at.attended + at.unexcused) : null)],
        ],
      },
    ],
    notes: [P('confidential')],
  };
}

/** Coach review pack: the profile and the development review, as the reviewer sees them. */
export async function coachReport(
  db: Db,
  user: AuthUser,
  coachId: string,
  profile: CoachProfile,
  reviews: CoachReviews,
  period: Period,
  lang: Lang,
  now: Date,
): Promise<ReportDoc> {
  const L = labeller(lang);
  const P = (k: string) => L.both(`reports.pdf.${k}`);
  const C = (k: string) => L.one(`reports.pdf.${k}`);
  const [p, r] = await Promise.all([
    profile.profile(user, coachId, period),
    reviews.review(user, coachId, now, period),
  ]);
  const [c] = await rowsOf<{ name: string; nameHi: string | null; humanId: string }>(
    db,
    sql`select name_en name, name_hi "nameHi", human_id "humanId" from coaches where id = ${coachId}`,
  );
  const periods = r.periods;
  return {
    title: L.both('reports.kind.coach_review_pack'),
    place: `${L.name(c!.name, c!.nameHi)} (${c!.humanId})`,
    period: `${period.key} (${date(period.from)} – ${date(period.to)})`,
    meta: [],
    sections: [
      {
        heading: P('squads'),
        table: {
          columns: [{ label: C('name') }, right(C('sport'), 110), right(C('athletes'), 60)],
          rows: p.squads.map((q) => [q.name, L.name(q.sportName, q.sportNameHi), num(q.athletes)]),
        },
      },
      {
        heading: P('coach'),
        lines: [
          [P('logging'), `${num(p.logging.logged)} / ${num(p.logging.expected)} (${pct(p.logging.rate)})`],
          [P('attendance'), pct(p.attendance.rate)],
          [
            P('testCoverage'),
            `${num(p.testCoverage.tested)} / ${num(p.testCoverage.athletes)} (${pct(p.testCoverage.rate)})`,
          ],
          ...Object.entries(p.statusMix).map(([k, n]) => [L.both(`status.${k}`), num(n)] as [string, string]),
        ],
      },
      {
        heading: P('metrics'),
        table: {
          columns: [{ label: C('metric') }, right(C('mean')), right(C('change')), right(C('n'))],
          rows: p.metrics.map((m) => [
            L.name(m.nameEn, m.nameHi),
            num(m.latestMean, 1),
            num(m.meanChange, 1),
            num(m.n),
          ]),
        },
      },
      {
        heading: P('review'),
        table: {
          columns: [
            { label: C('sport') },
            right(C('period'), 75),
            right(C('athletes'), 55),
            right(C('index'), 120),
          ],
          rows: periods.map((x) => [
            L.name(x.sportName, x.sportNameHi),
            date(x.periodEnd),
            num(x.nAthletes),
            x.shown && x.index?.estimate !== null && x.index?.estimate !== undefined
              ? `${num(x.index.estimate, 2)} (${num(x.index.lower, 2)} – ${num(x.index.upper, 2)})`
              : P('notShown'),
          ]),
        },
      },
    ],
    notes: [P('timetableBasis'), P('confidential')],
  };
}

export type { NodeLevel };
