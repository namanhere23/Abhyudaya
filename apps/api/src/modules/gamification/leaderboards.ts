import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  adjustForMethod,
  ageCategoryAt,
  decimalAge,
  eligibleForBoard,
  initialsName,
  istToday,
  rankEntries,
  relativeAgeQuarter,
  seasonStartOn,
  type Direction,
  type MeasurementMethod,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { ForbiddenError, NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import { rowsOf } from '../talent/sql';
import type { EngineSettings } from './facts';

export interface BoardQuery {
  scopeLevel?: 'institution' | 'district' | 'state';
  scopeId?: string;
  sportId?: string;
  ageCategory?: string;
  sex?: 'F' | 'M' | 'X';
}

type Definition = typeof s.leaderboardDefinitions.$inferSelect;

interface Home {
  athleteId: string | null;
  coachId: string | null;
  institutionId: string | null;
  districtId: string | null;
}

interface Candidate {
  id: string;
  name: string;
  value: number;
  dob: string;
  context: { relativeAgeQuarter: number | null; maturityCategory: string | null };
  lower?: number | null;
  upper?: number | null;
  sportName?: string | null;
}

const isAthleteViewer = (u: AuthUser) => u.scopeLevel === 'self';
const isoMinusMonths = (iso: string, months: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
};

/**
 * Leaderboards (P16-T03) with the fairness safeguards of PRD §10.7: an athlete board always compares one
 * sport, age category and sex; only valid results count, verified-only boards count only verified ones and
 * an exceptional result counts once verified; a board with fewer than its minimum participants is hidden;
 * equal values share a rank; the formula is shown; and people outside the viewer's own scope appear as a
 * first name and initial. Coach boards follow decision D5.
 */
export class Leaderboards {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
  ) {}

  /** The boards the user can open, and the configured age categories a staff viewer picks from. */
  async definitions(user: AuthUser) {
    const policy = await this.config.get<{ ageCategories: number[] }>('benchmarks.policy');
    const ageCategories = [...policy.ageCategories]
      .sort((a, b) => a - b)
      .map((l) => ageCategoryAt(l - 1, policy.ageCategories))
      .concat(ageCategoryAt(Number.MAX_SAFE_INTEGER, policy.ageCategories));
    const rows = await this.db
      .select()
      .from(s.leaderboardDefinitions)
      .where(eq(s.leaderboardDefinitions.active, true))
      .orderBy(s.leaderboardDefinitions.sortOrder);
    const boards = rows
      .filter((d) => d.subjectType === 'athlete' || !isAthleteViewer(user))
      .map((d) => ({
        code: d.code,
        subjectType: d.subjectType,
        nameEn: d.nameEn,
        nameHi: d.nameHi,
        descriptionEn: d.descriptionEn,
        descriptionHi: d.descriptionHi,
        measure: d.measure,
        measureCode: d.measureCode,
        scopeLevels: d.scopeLevels,
        period: d.period,
        minParticipants: d.minParticipants,
        verifiedOnly: d.verifiedOnly,
      }));
    return { boards, ageCategories };
  }

  /** Where the viewer belongs: their athlete record, coach record, institution and district. */
  private async home(user: AuthUser): Promise<Home> {
    if (user.scopeLevel === 'self' && user.scopeId) {
      const [a] = await rowsOf<{ institutionId: string | null; districtId: string | null }>(
        this.db,
        sql`select a.primary_institution_id "institutionId", i.district_id "districtId" from athletes a
          left join institutions i on i.id = a.primary_institution_id where a.id = ${user.scopeId}`,
      );
      return { athleteId: user.scopeId, coachId: null, ...(a ?? { institutionId: null, districtId: null }) };
    }
    const [c] = await rowsOf<{ id: string; institutionId: string; districtId: string }>(
      this.db,
      sql`select c.id, c.primary_institution_id "institutionId", i.district_id "districtId" from coaches c
        join institutions i on i.id = c.primary_institution_id where c.user_id = ${user.userId} and c.deleted_at is null`,
    );
    if (user.role === 'coach' && c)
      return { athleteId: null, coachId: c.id, institutionId: c.institutionId, districtId: c.districtId };
    if (user.scopeLevel === 'institution') {
      const [i] = await rowsOf<{ districtId: string }>(
        this.db,
        sql`select district_id "districtId" from institutions where id = ${user.scopeId}`,
      );
      return {
        athleteId: null,
        coachId: null,
        institutionId: user.scopeId,
        districtId: i?.districtId ?? null,
      };
    }
    return {
      athleteId: null,
      coachId: null,
      institutionId: null,
      districtId: user.scopeLevel === 'district' ? user.scopeId : null,
    };
  }

  private scopeOf(def: Definition, q: BoardQuery, home: Home) {
    const level = q.scopeLevel ?? (def.scopeLevels[0] as 'institution' | 'district' | 'state');
    if (!def.scopeLevels.includes(level))
      throw new RuleViolationError('scope_not_offered', 'This board is not kept at that level', [
        { path: 'scopeLevel', message: `One of ${def.scopeLevels.join(', ')}` },
      ]);
    if (level === 'state') return { level, id: null };
    // An athlete's boards are always their own institution or district.
    const own = level === 'institution' ? home.institutionId : home.districtId;
    const id = home.athleteId ? own : (q.scopeId ?? own);
    if (!id)
      throw new RuleViolationError('choose_scope', 'Choose the institution or district', [
        { path: 'scopeId', message: 'Required for your position' },
      ]);
    return { level, id };
  }

  async board(user: AuthUser, code: string, q: BoardQuery, now = new Date()) {
    await this.policy.require(user, 'gamification.view');
    const [def] = await this.db
      .select()
      .from(s.leaderboardDefinitions)
      .where(and(eq(s.leaderboardDefinitions.code, code), eq(s.leaderboardDefinitions.active, true)));
    if (!def) throw new NotFoundError('Leaderboard');
    const [engine, seasonStart, nameDisplay, cutoff] = await Promise.all([
      this.config.get<EngineSettings>('gamification.engine'),
      this.config.get<string>('gamification.season_start'),
      this.config.get<'initials' | 'names'>('gamification.athlete_name_display'),
      this.config.get<string>('analytics.relative_age_cutoff'),
    ]);
    const today = istToday(now);
    const from =
      def.period === 'season'
        ? seasonStartOn(today, seasonStart)
        : def.period === 'quarter'
          ? isoMinusMonths(today, engine.quarterMonths)
          : '1900-01-01';
    const home = await this.home(user);
    const scope = this.scopeOf(def, q, home);
    const period = { kind: def.period, from, to: today };
    const meta = {
      code: def.code,
      nameEn: def.nameEn,
      nameHi: def.nameHi,
      descriptionEn: def.descriptionEn,
      descriptionHi: def.descriptionHi,
      measure: def.measure,
      measureCode: def.measureCode,
      minParticipants: def.minParticipants,
      verifiedOnly: def.verifiedOnly,
    };
    if (def.subjectType === 'coach') {
      if (isAthleteViewer(user)) throw new ForbiddenError();
      return {
        definition: meta,
        scope,
        period,
        ...(await this.coachBoard(user, def, scope, from, home, engine, now)),
      };
    }
    const category = await this.category(q, home, today);
    const candidates = await this.athletes(def, scope, category, from, today, cutoff);
    const { direction, decimals, unit } = await this.measureOf(def);
    const ranked = rankEntries(candidates, direction, decimals);
    const visible = await this.visibleAthletes(
      user,
      candidates.map((c) => c.id),
    );
    const strict = nameDisplay === 'initials' || def.visibility === 'initials';
    const entry = (r: (typeof ranked)[number]) => ({
      rank: r.rank,
      tied: r.tied,
      subjectId: visible.has(r.entry.id) ? r.entry.id : null,
      name: visible.has(r.entry.id) || !strict ? r.entry.name : initialsName(r.entry.name),
      isSelf: r.entry.id === home.athleteId,
      value: r.entry.value,
      context: r.entry.context,
    });
    const hidden = candidates.length < def.minParticipants;
    const top = hidden ? [] : ranked.slice(0, engine.boardTop).map(entry);
    const mine = ranked.find((r) => r.entry.id === home.athleteId);
    return {
      definition: meta,
      scope,
      period,
      category,
      unit,
      direction,
      decimals,
      participants: candidates.length,
      hidden,
      entries: top,
      self: !hidden && mine && !top.some((t) => t.isSelf) ? entry(mine) : null,
      distribution: null,
    };
  }

  /** The board's category: an athlete's own; staff must choose all three, so no board mixes categories. */
  private async category(q: BoardQuery, home: Home, today: string) {
    const policy = await this.config.get<{ ageCategories: number[] }>('benchmarks.policy');
    if (home.athleteId) {
      const [a] = await rowsOf<{ sex: 'F' | 'M' | 'X'; dob: string; sportId: string | null }>(
        this.db,
        sql`select a.sex, a.date_of_birth::text dob,
            (select e.sport_id from enrolments e
              where e.athlete_id = a.id and e.status = 'active' and e.deleted_at is null
              order by e.is_primary desc, e.start_on limit 1) "sportId"
          from athletes a where a.id = ${home.athleteId}`,
      );
      if (!a?.sportId) throw new RuleViolationError('no_sport', 'You are not enrolled in a sport yet', []);
      const sportId = q.sportId ?? a.sportId;
      return {
        sportId,
        ageCategory: ageCategoryAt(decimalAge(a.dob, new Date(`${today}T00:00:00Z`)), policy.ageCategories),
        sex: a.sex,
      };
    }
    if (!q.sportId || !q.ageCategory || !q.sex)
      throw new RuleViolationError('choose_category', 'Choose a sport, age category and sex', [
        { path: 'category', message: 'A board compares one sport, age category and sex' },
      ]);
    return { sportId: q.sportId, ageCategory: q.ageCategory, sex: q.sex };
  }

  private async measureOf(
    def: Definition,
  ): Promise<{ direction: Direction; decimals: number; unit: string }> {
    if (def.measure === 'test') {
      const [t] = await rowsOf<{ direction: Direction; decimals: number; unit: string }>(
        this.db,
        sql`select direction, decimals, unit from test_versions where test_code = ${def.measureCode}
          order by version desc limit 1`,
      );
      if (!t) throw new NotFoundError('Test');
      return t;
    }
    if (def.measure === 'xp') return { direction: 'higher', decimals: 0, unit: 'XP' };
    if (def.measure === 'improvement') return { direction: 'higher', decimals: 2, unit: 'c' };
    return { direction: 'higher', decimals: 1, unit: '/100' };
  }

  /** Athletes of the board's sport, age category and sex in scope, with the value the board ranks. */
  private async athletes(
    def: Definition,
    scope: { level: string; id: string | null },
    cat: { sportId: string; ageCategory: string; sex: string },
    from: string,
    today: string,
    cutoff: string,
  ): Promise<Candidate[]> {
    const policy = await this.config.get<{ ageCategories: number[] }>('benchmarks.policy');
    const where =
      scope.level === 'institution'
        ? sql`and e.institution_id = ${scope.id}`
        : scope.level === 'district'
          ? sql`and i.district_id = ${scope.id}`
          : sql``;
    const pool = await rowsOf<{
      id: string;
      name: string;
      sex: string;
      dob: string;
      rq: number | null;
      maturity: string | null;
    }>(
      this.db,
      sql`select distinct a.id, a.name_en name, a.sex, a.date_of_birth::text dob,
          ts.relative_age_quarter rq, ts.maturity_category maturity
        from athletes a
        join enrolments e on e.athlete_id = a.id and e.status = 'active' and e.deleted_at is null
          and e.sport_id = ${cat.sportId}
        join institutions i on i.id = e.institution_id
        left join talent_signals ts on ts.athlete_id = a.id and ts.is_latest
        where a.deleted_at is null and a.status = 'active' and a.sex = ${cat.sex} ${where}`,
    );
    const asOf = new Date(`${today}T00:00:00Z`);
    const people = pool.filter(
      (p) => ageCategoryAt(decimalAge(p.dob, asOf), policy.ageCategories) === cat.ageCategory,
    );
    if (!people.length) return [];
    const ids = sql.join(
      people.map((p) => sql`${p.id}::uuid`),
      sql`, `,
    );
    let values = new Map<string, number>();
    if (def.measure === 'metric') {
      const rows = await rowsOf<{ id: string; v: number }>(
        this.db,
        sql`select distinct on (athlete_id) athlete_id id, score v from metric_scores
          where athlete_id in (${ids}) and metric_code = ${def.measureCode} and score is not null
            and deleted_at is null and as_of between ${from}::date and ${today}::date
          order by athlete_id, as_of desc`,
      );
      values = new Map(rows.map((r) => [r.id, r.v]));
    } else if (def.measure === 'improvement') {
      const rows = await rowsOf<{ id: string; v: number }>(
        this.db,
        sql`select distinct on (athlete_id) athlete_id id, composite_c v from progress_status
          where athlete_id in (${ids}) and composite_c is not null and deleted_at is null
            and cycle_end between ${from}::date and ${today}::date
          order by athlete_id, cycle_end desc, created_at desc`,
      );
      values = new Map(rows.map((r) => [r.id, r.v]));
    } else if (def.measure === 'xp') {
      const rows = await rowsOf<{ id: string; v: number }>(
        this.db,
        sql`select subject_id id, sum(xp)::int v from xp_ledger
          where subject_type = 'athlete' and subject_id in (${ids}) and earned_on between ${from}::date and ${today}::date
          group by subject_id`,
      );
      values = new Map(rows.map((r) => [r.id, r.v]));
    } else if (def.measure === 'test') {
      const handTiming = await this.config.get<Record<string, number>>('assessment.hand_timing_adjustment_s');
      const rows = await rowsOf<{
        id: string;
        value: number;
        adjusted: number | null;
        method: MeasurementMethod;
        status: 'valid' | 'absent' | 'injured' | 'invalid';
        superseded: boolean;
        exceptional: boolean;
        verification: string;
        direction: Direction;
        decimals: number;
      }>(
        this.db,
        sql`select r.athlete_id id, r.value, d.adjusted_value adjusted, r.method, r.status, r.superseded,
            r.exceptional, r.verification, tv.direction, tv.decimals
          from results r join test_versions tv on tv.id = r.test_version_id
          left join derived_scores d on d.result_id = r.id
          where r.athlete_id in (${ids}) and r.test_code = ${def.measureCode} and r.deleted_at is null
            and r.value is not null and r.measured_on between ${from}::date and ${today}::date`,
      );
      for (const r of rows) {
        const ok = eligibleForBoard({ ...cat, ...r }, cat, def.verifiedOnly);
        if (!ok) continue;
        const v = r.adjusted ?? adjustForMethod(r.value, r.method, def.measureCode!, handTiming, r.decimals);
        const cur = values.get(r.id);
        if (cur === undefined || (r.direction === 'lower' ? v < cur : v > cur)) values.set(r.id, v);
      }
    }
    return people
      .filter((p) => values.has(p.id))
      .map((p) => ({
        id: p.id,
        name: p.name,
        dob: p.dob,
        value: values.get(p.id)!,
        context: {
          relativeAgeQuarter: p.rq ?? relativeAgeQuarter(p.dob, cutoff),
          maturityCategory: p.maturity,
        },
      }));
  }

  /** Athletes the viewer may see by name: those within their own access scope. */
  private async visibleAthletes(user: AuthUser, athleteIds: string[]): Promise<Set<string>> {
    if (!athleteIds.length) return new Set();
    if (isAthleteViewer(user)) return new Set(user.scopeId ? [user.scopeId] : []);
    const rule = await this.policy.ruleFor(user.role, 'athletes.view');
    if (!rule) return new Set();
    const filter = await this.policy.athleteFilter(user, 'athletes.view');
    const rows = await this.db
      .select({ id: s.athletes.id })
      .from(s.athletes)
      .where(and(inArray(s.athletes.id, athleteIds), filter));
    return new Set(rows.map((r) => r.id));
  }

  /**
   * Coach boards (D5): context-adjusted index with its interval, or practice XP; coaches below the minimum
   * data are not ranked. With `officials_and_self`, a coach sees only their own rank and the anonymous
   * spread of the others' values; officials see the board.
   */
  private async coachBoard(
    user: AuthUser,
    def: Definition,
    scope: { level: string; id: string | null },
    from: string,
    home: Home,
    engine: EngineSettings,
    now: Date,
  ) {
    const visibility = await this.config.get<'officials_and_self' | 'all'>(
      'gamification.coach_leaderboard_visibility',
    );
    const where = scope.level === 'district' ? sql`and i.district_id = ${scope.id}` : sql``;
    let rows: (Candidate & { coachId: string })[];
    if (def.measure === 'coach_index') {
      const xs = await rowsOf<{
        coachId: string;
        name: string;
        sportName: string | null;
        value: number;
        lower: number | null;
        upper: number | null;
      }>(
        this.db,
        sql`with latest as (select max(period_end) p from coach_summaries where kind = 'index' and shared_at <= ${now})
          select cs.coach_id "coachId", c.name_en name, sp.name "sportName", cs.estimate value, cs.lower, cs.upper
          from coach_summaries cs
          join latest on cs.period_end = latest.p
          join coaches c on c.id = cs.coach_id and c.active and c.deleted_at is null
          join institutions i on i.id = c.primary_institution_id
          left join sports sp on sp.id = cs.sport_id
          where cs.kind = 'index' and cs.category <> 'insufficient' and cs.estimate is not null
            and cs.shared_at <= ${now} ${where}`,
      );
      rows = xs.map((x, i) => ({
        ...x,
        id: `${x.coachId}:${i}`,
        dob: '',
        context: { relativeAgeQuarter: null, maturityCategory: null },
      }));
    } else {
      const xs = await rowsOf<{ coachId: string; name: string; value: number }>(
        this.db,
        sql`select c.id "coachId", c.name_en name, coalesce(sum(x.xp), 0)::int value
          from coaches c join institutions i on i.id = c.primary_institution_id
          join xp_ledger x on x.subject_type = 'coach' and x.subject_id = c.id
            and x.earned_on between ${from}::date and ${istToday(now)}::date
          where c.active and c.deleted_at is null ${where}
          group by c.id, c.name_en`,
      );
      rows = xs.map((x) => ({
        ...x,
        id: x.coachId,
        dob: '',
        context: { relativeAgeQuarter: null, maturityCategory: null },
      }));
    }
    const decimals = def.measure === 'coach_index' ? 2 : 0;
    const ranked = rankEntries(rows, 'higher', decimals);
    const hidden = rows.length < def.minParticipants;
    const entry = (r: (typeof ranked)[number]) => ({
      rank: r.rank,
      tied: r.tied,
      subjectId: r.entry.coachId,
      name: r.entry.sportName ? `${r.entry.name} (${r.entry.sportName})` : r.entry.name,
      isSelf: r.entry.coachId === home.coachId,
      value: r.entry.value,
      lower: r.entry.lower ?? null,
      upper: r.entry.upper ?? null,
      context: r.entry.context,
    });
    const common = {
      category: null,
      unit: def.measure === 'coach_index' ? 'index' : 'XP',
      direction: 'higher' as const,
      decimals,
      participants: rows.length,
      hidden,
    };
    if (user.role === 'coach' && visibility !== 'all') {
      const own = hidden ? [] : ranked.filter((r) => r.entry.coachId === home.coachId).map(entry);
      return {
        ...common,
        entries: own,
        self: null,
        distribution: hidden ? null : rows.map((r) => r.value).sort((a, b) => b - a),
      };
    }
    if (user.role === 'coach' || (await this.policy.ruleFor(user.role, 'coach_dev.view')) !== undefined)
      return {
        ...common,
        entries: hidden ? [] : ranked.slice(0, engine.boardTop).map(entry),
        self: null,
        distribution: null,
      };
    throw new ForbiddenError();
  }
}
