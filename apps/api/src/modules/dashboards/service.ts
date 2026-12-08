import { sql } from 'drizzle-orm';
import {
  clipPeriod,
  compareKpi,
  istToday,
  parsePeriod,
  periodOf,
  periodSeries,
  previousPeriod,
  quantileBreaks,
  relativeAgeQuarter,
  share,
  type KpiBetter,
  type Period,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { asc, eq } from 'drizzle-orm';
import { ForbiddenError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { InstitutionService } from '../registry/institutions';
import { rowsOf } from '../talent/sql';
import {
  athletesOn,
  attendanceByPeriod,
  casesAround,
  dqScoresOn,
  institutionsIn,
  nodeAthletes,
  type AthleteFact,
  type AttendanceRow,
  type CaseRow,
  type InstitutionPlace,
} from './facts';
import { CHILD_LEVEL, describeNode, inNode, keyAt, nodeCondition, type NodeLevel, type Place } from './nodes';

export interface DashboardSettings {
  stateNameEn: string;
  stateNameHi: string;
  coverageDays: number;
  trendPeriods: number;
  funnelLevels: number[];
  mapClasses: number;
  defaultPeriod: 'month' | 'quarter';
  /** Seconds a state or division summary may be served from memory (0 or missing: always computed). */
  cacheSeconds?: number;
}

/** Aggregate views worth caching: every athlete in the state or a division, over several periods. */
const CACHED_LEVELS: ReadonlySet<NodeLevel> = new Set(['state', 'division']);
const CACHE_MAX_ENTRIES = 200;

export interface DashboardQuery {
  level?: NodeLevel;
  id?: string;
  period?: string;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const STALLED = new Set(['stalled', 'declining']);

/** The figures every KPI and child row is made of, for one set of athletes and places. */
interface Slice {
  athletes: AthleteFact[];
  attendance: AttendanceRow[];
  cases: CaseRow[];
  institutions: InstitutionPlace[];
  dq: Map<string, number>;
  facility: Map<string, number | null>;
}

function figures(x: Slice, period: Period) {
  const withStatus = x.athletes.filter((a) => a.status && a.status !== 'insufficient_data');
  const attended = x.attendance.reduce((a, r) => a + r.attended, 0);
  const unexcused = x.attendance.reduce((a, r) => a + r.unexcused, 0);
  const closed = x.cases.filter((c) => c.closedAt && c.closedAt >= period.from && c.closedAt <= period.to);
  const open = x.cases.filter((c) => !c.closedAt || c.closedAt > period.to);
  const dq = x.institutions.map((i) => x.dq.get(i.institutionId)).filter((v): v is number => v !== undefined);
  const fac = x.institutions
    .map((i) => x.facility.get(i.institutionId))
    .filter((v): v is number => typeof v === 'number');
  return {
    athletes: x.athletes.length,
    tested: x.athletes.filter((a) => a.tested).length,
    withStatus: withStatus.length,
    stalled: withStatus.filter((a) => STALLED.has(a.status!)).length,
    onTrack: withStatus.filter((a) => a.status === 'on_track').length,
    attended,
    unexcused,
    closed: closed.length,
    closedOnTime: closed.filter((c) => c.onTime).length,
    open: open.length,
    dqScore: mean(dq),
    facilityIndex: mean(fac),
  };
}

type Figures = ReturnType<typeof figures>;

/** KPI values by catalogue code; codes the API does not know stay null. */
function kpiValues(f: Figures, extra: Record<string, number | null>): Record<string, number | null> {
  return {
    athletes_active: f.athletes,
    test_coverage: share(f.tested, f.athletes),
    attendance_rate: share(f.attended, f.attended + f.unexcused),
    on_track_rate: share(f.onTrack, f.withStatus),
    stalled_rate: share(f.stalled, f.withStatus),
    case_on_time: share(f.closedOnTime, f.closed),
    open_cases: f.open,
    dq_score: f.dqScore,
    facility_index: f.facilityIndex,
    ...extra,
  };
}

/**
 * Role dashboards for any scope node (FR-DSH-01…03, PRD S7, S8): KPI tiles with definitions and the previous
 * period, status mix, children with the figures behind the funnel plot, trends, talent pipeline, relative-age
 * distribution, deadline performance, a district map for state and division, and institution extras.
 */
export class DashboardService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly institutions: InstitutionService,
  ) {}

  settings() {
    return this.config.get<DashboardSettings>('dashboards.settings');
  }

  /** The node a user lands on: their own scope (a coach: their first squad). */
  async defaultNode(user: AuthUser): Promise<{ level: NodeLevel; id: string | null }> {
    const rule = await this.policy.require(user, 'dashboards.view');
    if (rule === 'own' || rule === 'own_only') {
      const [q] = await rowsOf<{ id: string }>(
        this.db,
        sql`select q.id from squads q join squad_coaches sc on sc.squad_id = q.id and sc.deleted_at is null
            and (sc.valid_to is null or sc.valid_to >= current_date)
          join coaches c on c.id = sc.coach_id and c.user_id = ${user.userId}
          where q.deleted_at is null order by q.name limit 1`,
      );
      if (!q) throw new ForbiddenError();
      return { level: 'squad', id: q.id };
    }
    if (user.scopeLevel === 'self') throw new ForbiddenError();
    return { level: user.scopeLevel, id: user.scopeLevel === 'state' ? null : user.scopeId };
  }

  /** 404 when the node is outside the user's scope; coaches may open only their own squads. */
  async assertNode(user: AuthUser, level: NodeLevel, id: string | null) {
    const rule = await this.policy.require(user, 'dashboards.view');
    if (level === 'squad') return this.policy.assertSquad(user, 'dashboards.view', id!);
    if (rule === 'own' || rule === 'own_only') throw new ForbiddenError();
    if (level === 'institution') return this.policy.assertInstitution(user, 'dashboards.view', id!);
    if (!(await this.policy.containsNode(user, level, id))) throw new ForbiddenError();
  }

  resolvePeriod(key: string | undefined, kind: 'month' | 'quarter', today: string): Period {
    const p = key ? parsePeriod(key) : periodOf(kind, today);
    if (!p || p.from > today)
      throw new RuleViolationError(
        'bad_period',
        'Choose a month (2026-11) or quarter (2026-Q3) that has started',
        [{ path: 'period', message: 'Expected YYYY-MM or YYYY-Qn, not in the future' }],
      );
    return p;
  }

  private async slice(
    node: { level: NodeLevel; id: string | null },
    p: Period,
    cov: number,
    cases: CaseRow[],
    insts: InstitutionPlace[],
    facility: Map<string, number | null>,
    attendance: AttendanceRow[],
    includeDq: boolean,
  ): Promise<Slice> {
    const [athletes, dq] = await Promise.all([
      athletesOn(this.db, node, p.to, cov),
      includeDq
        ? dqScoresOn(
            this.db,
            insts.map((i) => i.institutionId),
            p.to,
          )
        : new Map<string, number>(),
    ]);
    const ids = new Set(athletes.map((a) => a.athleteId));
    const placeOf = (c: CaseRow): Place | null =>
      c.institutionId && c.districtId && c.divisionId
        ? {
            squadId: null,
            institutionId: c.institutionId,
            districtId: c.districtId,
            divisionId: c.divisionId,
          }
        : null;
    const mine = cases.filter((c) => {
      if (c.createdAt > p.to) return false;
      if (node.level === 'squad') return !!c.athleteId && ids.has(c.athleteId);
      if (node.level === 'state') return true;
      if (node.level === 'district' || node.level === 'division') {
        if (c.districtId && (node.level === 'district' ? c.districtId === node.id : c.divisionId === node.id))
          return true;
      }
      const pl = placeOf(c);
      return pl ? inNode(node, pl) : false;
    });
    return { athletes, attendance, cases: mine, institutions: insts, dq, facility };
  }

  async summary(user: AuthUser, q: DashboardQuery, now = new Date()) {
    const target = q.level
      ? { level: q.level, id: q.level === 'state' ? null : (q.id ?? null) }
      : await this.defaultNode(user);
    if (target.level !== 'state' && !target.id)
      throw new RuleViolationError('choose_node', 'Choose which place to show', [
        { path: 'id', message: 'Required' },
      ]);
    await this.assertNode(user, target.level, target.id);
    const { cacheSeconds = 0 } = await this.settings();
    if (!CACHED_LEVELS.has(target.level) || cacheSeconds <= 0) return this.build(target, q.period, now);
    // The summary depends only on the node and the period, and access was checked above, so one cached
    // copy serves everyone allowed to see the node. Promises are cached, so concurrent loads share a run.
    const key = `${target.level}:${target.id ?? ''}:${q.period ?? ''}:${istToday(now)}`;
    const hit = this.cache.get(key);
    if (hit && now.getTime() - hit.at < cacheSeconds * 1000) return hit.value;
    if (this.cache.size >= CACHE_MAX_ENTRIES) this.cache.clear();
    const value = this.build(target, q.period, now);
    this.cache.set(key, { at: now.getTime(), value });
    value.catch(() => this.cache.delete(key));
    return value;
  }

  private readonly cache = new Map<string, { at: number; value: ReturnType<DashboardService['build']> }>();

  /** The summary for a node, without a scope check: for callers that checked it (or scheduled reports). */
  async build(
    target: { level: NodeLevel; id: string | null },
    periodKey: string | undefined,
    now = new Date(),
  ) {
    const cfg = await this.settings();
    const today = istToday(now);
    const period = this.resolvePeriod(periodKey, cfg.defaultPeriod, today);
    const cur = clipPeriod(period, today);
    const prev = previousPeriod(period);
    const { node, path } = await describeNode(this.db, target.level, target.id, {
      en: cfg.stateNameEn,
      hi: cfg.stateNameHi,
    });
    const series = periodSeries(period, Math.max(2, cfg.trendPeriods)).map((p) => clipPeriod(p, today));
    const insts = await institutionsIn(this.db, target);
    const facilityByInst = new Map<string, number | null>();
    for (const [id, sports] of await this.institutions.facilityIndexes(insts.map((i) => i.institutionId)))
      facilityByInst.set(id, mean(sports.map((x) => x.index).filter((v): v is number => v !== null)));
    const [cases, attendance] = await Promise.all([
      casesAround(this.db, series[0]!.from, cur.to, now),
      attendanceByPeriod(this.db, target, series),
    ]);
    const sliceFor = (p: Period) =>
      this.slice(
        target,
        p,
        cfg.coverageDays,
        cases,
        insts,
        p.key === cur.key ? facilityByInst : new Map(),
        attendance.get(p.from) ?? [],
        p.key === cur.key || p.key === prev.key,
      );
    const [current, previous] = await Promise.all([sliceFor(cur), sliceFor(prev)]);
    const extra = await this.liveCounts(target);
    const fNow = figures(current, cur);
    const fPrev = figures(previous, prev);
    const now$ = kpiValues(fNow, extra);
    const prev$ = kpiValues(fPrev, { verification_backlog: null, dq_open_issues: null });
    const defs = (
      await this.db
        .select()
        .from(s.kpiDefinitions)
        .where(eq(s.kpiDefinitions.active, true))
        .orderBy(asc(s.kpiDefinitions.sortOrder))
    ).filter((d) => d.levels.includes(target.level));
    const fill = (t: string) => t.replaceAll('{{coverageDays}}', String(cfg.coverageDays));
    const kpis = defs.map((d) => {
      const c = compareKpi(now$[d.code] ?? null, prev$[d.code] ?? null, d.better as KpiBetter);
      return {
        code: d.code,
        nameEn: d.nameEn,
        nameHi: d.nameHi,
        definitionEn: fill(d.definitionEn),
        definitionHi: fill(d.definitionHi),
        unit: d.unit,
        better: d.better,
        ...c,
      };
    });
    const trends = [];
    for (const p of series) {
      const sl = p.key === cur.key ? current : p.key === prev.key ? previous : await sliceFor(p);
      const v = kpiValues(figures(sl, p), {});
      trends.push({
        period: p.key,
        testCoverage: v.test_coverage ?? null,
        stalledRate: v.stalled_rate ?? null,
        attendanceRate: v.attendance_rate ?? null,
        caseOnTime: v.case_on_time ?? null,
      });
    }
    const [runs, children, pipeline, metrics] = await Promise.all([
      rowsOf<{ at: string }>(
        this.db,
        sql`select finished_at::text at from analytics_runs where status = 'completed' order by finished_at desc limit 1`,
      ),
      this.children(target, current, cur),
      this.pipeline(target, cur.to),
      this.metricMeans(target, cur.to),
    ]);
    const cutoff = await this.config.get<string>('analytics.relative_age_cutoff');
    const raq = [0, 0, 0, 0];
    for (const a of current.athletes) raq[relativeAgeQuarter(a.dob, cutoff) - 1]!++;
    const statusMix: Record<string, number> = {};
    for (const a of current.athletes) {
      const k = a.status ?? 'none';
      statusMix[k] = (statusMix[k] ?? 0) + 1;
    }
    return {
      node,
      path,
      childLevel: CHILD_LEVEL[target.level],
      period: cur,
      previousPeriod: prev,
      dataAsOf: runs[0]?.at ?? null,
      generatedAt: now.toISOString(),
      kpis,
      statusMix,
      children,
      funnelLevels: cfg.funnelLevels,
      trends,
      pipeline,
      relativeAge: { q1: raq[0]!, q2: raq[1]!, q3: raq[2]!, q4: raq[3]! },
      deadlines: {
        closed: fNow.closed,
        onTime: fNow.closedOnTime,
        open: fNow.open,
        overdue: current.cases.filter((c) => c.overdue).length,
      },
      metrics,
      map:
        target.level === 'state' || target.level === 'division'
          ? await this.map(target, current, cfg.mapClasses)
          : null,
      institution:
        target.level === 'institution' ? await this.institutionExtras(target.id!, today, current) : null,
    };
  }

  /** Counts that exist only "now": verification backlog and open data-quality issues. */
  private async liveCounts(node: { level: NodeLevel; id: string | null }) {
    const today = istToday();
    const [r] = await rowsOf<{ backlog: number; dq: number }>(
      this.db,
      sql`with roster as materialized (${nodeAthletes(node, today)}) select
          (select count(*)::int from results r where r.exceptional and r.verification in ('unverified', 'evidence_attached')
            and r.status = 'valid' and not r.superseded and r.deleted_at is null
            and r.athlete_id in (select athlete_id from roster))
          + (select count(*)::int from competition_results cr where cr.verification in ('unverified', 'evidence_attached')
            and cr.superseded = 0 and cr.deleted_at is null and cr.athlete_id in (select athlete_id from roster)) backlog,
          (select count(*)::int from dq_issues q join institutions i on i.id = q.institution_id
            where q.status = 'open' and ${node.level === 'squad' ? sql`false` : nodeCondition(node)}) dq`,
    );
    return { verification_backlog: r?.backlog ?? 0, dq_open_issues: r?.dq ?? 0 };
  }

  /** One row per child node with the figures behind its tiles and the funnel plot. */
  private async children(node: { level: NodeLevel; id: string | null }, x: Slice, p: Period) {
    const level = CHILD_LEVEL[node.level];
    type Named = { id: string; name: string; nameHi: string | null };
    let named: Named[];
    if (level === 'athlete')
      named = x.athletes.map((a) => ({ id: a.athleteId, name: a.name, nameHi: a.nameHi }));
    else if (level === 'squad')
      named = await rowsOf<Named>(
        this.db,
        sql`select id, name, null "nameHi" from squads where institution_id = ${node.id} and deleted_at is null order by name`,
      );
    else if (level === 'institution')
      named = x.institutions
        .map((i) => ({ id: i.institutionId, name: i.name, nameHi: i.nameHi }))
        .sort((a, b) => a.name.localeCompare(b.name));
    else if (level === 'district')
      named = await rowsOf<Named>(
        this.db,
        sql`select id, name, name_hi "nameHi" from districts where division_id = ${node.id} order by name`,
      );
    else
      named = await rowsOf<Named>(
        this.db,
        sql`select id, name, name_hi "nameHi" from divisions order by name`,
      );
    const key = (r: Place & { athleteId?: string | null }) => keyAt(level, r);
    const caseKey = (c: CaseRow) =>
      level === 'athlete'
        ? c.athleteId
        : level === 'squad'
          ? null
          : level === 'institution'
            ? c.institutionId
            : level === 'district'
              ? c.districtId
              : c.divisionId;
    const instKey = (i: InstitutionPlace) =>
      level === 'institution'
        ? i.institutionId
        : level === 'district'
          ? i.districtId
          : level === 'division'
            ? i.divisionId
            : null;
    return named.map((n) => {
      const f = figures(
        {
          athletes: x.athletes.filter((a) => key(a) === n.id),
          attendance: x.attendance.filter((a) => key(a) === n.id),
          cases: x.cases.filter((c) => caseKey(c) === n.id),
          institutions: x.institutions.filter((i) => instKey(i) === n.id),
          dq: x.dq,
          facility: x.facility,
        },
        p,
      );
      const athlete = level === 'athlete' ? x.athletes.find((a) => a.athleteId === n.id) : undefined;
      return {
        id: n.id,
        name: n.name,
        nameHi: n.nameHi,
        athletes: f.athletes,
        tested: f.tested,
        withStatus: f.withStatus,
        stalled: f.stalled,
        onTrack: f.onTrack,
        testCoverage: share(f.tested, f.athletes),
        attendanceRate: share(f.attended, f.attended + f.unexcused),
        openCases: f.open,
        dqScore: f.dqScore,
        facilityIndex: f.facilityIndex,
        status: athlete?.status ?? null,
      };
    });
  }

  /** Talent pipeline counts inside the node: signal, watchlist, invited, nominated, selected. */
  private async pipeline(node: { level: NodeLevel; id: string | null }, on: string) {
    const [r] = await rowsOf<{
      signals: number;
      watchlist: number;
      invited: number;
      nominated: number;
      selected: number;
    }>(
      this.db,
      sql`with roster as materialized (${nodeAthletes(node, on)}) select
          (select count(*)::int from talent_signals where is_latest and athlete_id in (select athlete_id from roster)) signals,
          (select count(*)::int from talent_signals where is_latest and on_watchlist and athlete_id in (select athlete_id from roster)) watchlist,
          (select count(*)::int from (select distinct on (athlete_id) action from watchlist_actions
            where athlete_id in (select athlete_id from roster) and created_at <= (${on}::date + 1) order by athlete_id, created_at desc) w
            where w.action = 'invite') invited,
          (select count(distinct athlete_id)::int from nominations where athlete_id in (select athlete_id from roster)
            and created_at <= (${on}::date + 1)) nominated,
          (select count(distinct athlete_id)::int from selection_candidates where decision = 'selected'
            and athlete_id in (select athlete_id from roster)) selected`,
    );
    return r ?? { signals: 0, watchlist: 0, invited: 0, nominated: 0, selected: 0 };
  }

  /** Mean latest metric score per metric among the node's athletes. */
  private metricMeans(node: { level: NodeLevel; id: string | null }, on: string) {
    return rowsOf<{ code: string; nameEn: string; nameHi: string; mean: number; n: number }>(
      this.db,
      sql`select m.metric_code code, d.name_en "nameEn", d.name_hi "nameHi", avg(m.score)::float8 mean, count(*)::int n
        from (select distinct on (athlete_id, metric_code) metric_code, score from metric_scores
              where athlete_id in (${nodeAthletes(node, on)}) and score is not null and deleted_at is null
                and as_of <= ${on}::date
              order by athlete_id, metric_code, as_of desc) m
        join metric_definitions d on d.code = m.metric_code
        group by m.metric_code, d.name_en, d.name_hi, d.display_order order by d.display_order`,
    );
  }

  /** Districts as dots at their headquarters, with rates and quantile class breaks (FR-DSH-08). */
  private async map(node: { level: NodeLevel; id: string | null }, x: Slice, classes: number) {
    const districts = await rowsOf<{
      id: string;
      name: string;
      nameHi: string | null;
      lat: number | null;
      lng: number | null;
    }>(
      this.db,
      sql`select id, name, name_hi "nameHi", latitude lat, longitude lng from districts
        where ${node.level === 'division' ? sql`division_id = ${node.id}` : sql`true`} order by name`,
    );
    const rows = districts.map((d) => {
      const f = figures(
        {
          ...x,
          athletes: x.athletes.filter((a) => a.districtId === d.id),
          attendance: [],
          cases: [],
          institutions: [],
        },
        {
          kind: 'month',
          key: '',
          from: '',
          to: '',
        },
      );
      return {
        ...d,
        athletes: f.athletes,
        testCoverage: share(f.tested, f.athletes),
        stalledRate: share(f.stalled, f.withStatus),
      };
    });
    const vals = (k: 'testCoverage' | 'stalledRate') =>
      rows.map((r) => r[k]).filter((v): v is number => v !== null);
    return {
      districts: rows,
      breaks: {
        testCoverage: quantileBreaks(vals('testCoverage'), classes),
        stalledRate: quantileBreaks(vals('stalledRate'), classes),
      },
    };
  }

  /** Institution home extras (S7): untested athletes, coming test days, facility status. */
  private async institutionExtras(id: string, today: string, x: Slice) {
    const [events, inspection] = await Promise.all([
      rowsOf<{ id: string; name: string; on: string; status: string }>(
        this.db,
        // The name is optional when a test day is planned: fall back to the squad, then the institution.
        sql`select e.id, coalesce(e.name, sq.name, i.name) "name",
            coalesce(e.held_on, e.scheduled_on)::text "on", e.status
          from assessment_events e
          join institutions i on i.id = e.institution_id
          left join squads sq on sq.id = e.squad_id
          where e.institution_id = ${id} and e.deleted_at is null
            and coalesce(e.held_on, e.scheduled_on) >= ${today}::date
          order by coalesce(e.held_on, e.scheduled_on) limit 5`,
      ),
      this.config.get<{ intervalDays: number }>('facilities.inspection'),
    ]);
    const [fac] = await rowsOf<{ items: number; poor: number; due: number }>(
      this.db,
      sql`select count(*)::int items,
          count(*) filter (where condition in ('poor', 'unavailable'))::int poor,
          count(*) filter (where last_inspected_on is null
            or last_inspected_on < ${today}::date - ${inspection.intervalDays}::int)::int due
        from facilities where institution_id = ${id}`,
    );
    const sports = (await this.institutions.facilityIndexes([id])).get(id) ?? [];
    return {
      untested: x.athletes.filter((a) => !a.tested).length,
      upcomingEvents: events,
      facilities: {
        index: mean(sports.map((s) => s.index).filter((v): v is number => v !== null)),
        items: fac?.items ?? 0,
        poor: fac?.poor ?? 0,
        inspectionsDue: fac?.due ?? 0,
        missing: [...new Set(sports.flatMap((s) => s.missing))],
      },
    };
  }
}

/** The dashboard summary of one node and period, as other modules consume it. */
export type DashboardSummary = Awaited<ReturnType<DashboardService['build']>>;
