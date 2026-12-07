import { and, asc, desc, eq, gte, isNull, sql } from 'drizzle-orm';
import {
  adjustForMethod,
  ageCategoryAt,
  decimalAge,
  distanceTo,
  initialsName,
  istToday,
  levelFor,
  percentileRank,
  seasonStartOn,
  type Criteria,
  type Direction,
  type MeasurementMethod,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { ForbiddenError, NotFoundError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import { rowsOf } from '../talent/sql';
import { athleteFacts, coachFacts, coachRosters, type BenchmarkLevels, type EngineSettings } from './facts';

type Subject = 'athlete' | 'coach';

/**
 * Progress toward a locked badge: for a single "at least" criterion, the current value and the target, so
 * the cabinet can say "7 of 10". Combined criteria show no bar (they are not one number).
 */
function progressOf(criteria: Criteria, facts: Record<string, unknown>) {
  if (!('fact' in criteria) || (criteria.op !== '>=' && criteria.op !== '>')) return null;
  const target = criteria.value;
  const current = facts[criteria.fact];
  if (typeof target !== 'number' || typeof current !== 'number') return null;
  return { current: Math.round(current * 100) / 100, target };
}

/** Athlete and coach gamification views (P16-T02, T04, T05): level, badges, records, streaks, insights. */
export class GamificationProfiles {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
  ) {}

  /** Who the signed-in user is in gamification: their athlete record or coach record. */
  async me(user: AuthUser) {
    if (user.scopeLevel === 'self' && user.scopeId)
      return { subjectType: 'athlete' as const, subjectId: user.scopeId };
    const [c] = await this.db
      .select({ id: s.coaches.id })
      .from(s.coaches)
      .where(and(eq(s.coaches.userId, user.userId), isNull(s.coaches.deletedAt)));
    if (!c) throw new NotFoundError('Athlete or coach record');
    return { subjectType: 'coach' as const, subjectId: c.id };
  }

  private async assertSubject(user: AuthUser, type: Subject, id: string) {
    if (type === 'athlete') return this.policy.assertAthlete(user, 'gamification.view', id);
    if (user.role === 'coach') {
      const mine = await this.me(user).catch(() => null);
      if (mine?.subjectId !== id) throw new ForbiddenError();
      return;
    }
    if (user.scopeLevel === 'self') throw new ForbiddenError();
    return this.policy.assertCoach(user, 'gamification.view', id);
  }

  private async settings() {
    const [engine, seasonStart, policy, profile] = await Promise.all([
      this.config.get<EngineSettings>('gamification.engine'),
      this.config.get<string>('gamification.season_start'),
      this.config.get<BenchmarkLevels & { ageCategories: number[] }>('benchmarks.policy'),
      this.config.get<{ coverageDays: number }>('coaching.profile'),
    ]);
    return { engine, seasonStart, policy, coverageDays: profile.coverageDays };
  }

  async profile(user: AuthUser, type: Subject, id: string, now = new Date()) {
    await this.assertSubject(user, type, id);
    const cfg = await this.settings();
    const today = istToday(now);
    const season = seasonStartOn(today, cfg.seasonStart);
    const [xp, levels, defs, awards, streaks, recent] = await Promise.all([
      rowsOf<{ total: number; season: number }>(
        this.db,
        sql`select coalesce(sum(xp), 0)::int total,
            coalesce(sum(xp) filter (where earned_on >= ${season}::date), 0)::int season
          from xp_ledger where subject_type = ${type} and subject_id = ${id}`,
      ),
      this.db.select().from(s.levelDefinitions).where(eq(s.levelDefinitions.subjectType, type)),
      this.db
        .select()
        .from(s.badgeDefinitions)
        .where(and(eq(s.badgeDefinitions.subjectType, type), eq(s.badgeDefinitions.active, true)))
        .orderBy(asc(s.badgeDefinitions.sortOrder)),
      this.db
        .select()
        .from(s.awards)
        .where(and(eq(s.awards.subjectType, type), eq(s.awards.subjectId, id), isNull(s.awards.deletedAt)))
        .orderBy(desc(s.awards.awardedAt)),
      this.db
        .select({
          kind: s.streaks.kind,
          current: s.streaks.current,
          best: s.streaks.best,
          lastEventOn: s.streaks.lastEventOn,
        })
        .from(s.streaks)
        .where(and(eq(s.streaks.subjectType, type), eq(s.streaks.subjectId, id))),
      this.db
        .select({ source: s.xpLedger.source, xp: s.xpLedger.xp, earnedOn: s.xpLedger.earnedOn })
        .from(s.xpLedger)
        .where(
          and(
            eq(s.xpLedger.subjectType, type),
            eq(s.xpLedger.subjectId, id),
            gte(s.xpLedger.earnedOn, season),
          ),
        )
        .orderBy(desc(s.xpLedger.earnedOn), desc(s.xpLedger.createdAt))
        .limit(10),
    ]);
    // Live facts, so a locked badge can show how close it is.
    let facts: Record<string, unknown> = {};
    if (type === 'athlete') {
      facts = (await athleteFacts(this.db, [id], today, cfg.engine, cfg.policy)).get(id)?.facts ?? {};
    } else {
      const rosters = (await coachRosters(this.db, today)).filter((r) => r.coachId === id);
      const athletes = await athleteFacts(
        this.db,
        rosters.map((r) => r.athleteId),
        today,
        cfg.engine,
        cfg.policy,
      );
      facts =
        (await coachFacts(this.db, [id], today, now, cfg.engine, cfg.coverageDays, rosters, athletes)).get(id)
          ?.facts ?? {};
    }
    const totals = xp[0] ?? { total: 0, season: 0 };
    return {
      subjectType: type,
      subjectId: id,
      xp: { total: totals.total, season: totals.season, seasonStart: season },
      level: levels.length ? levelFor(totals.total, levels) : null,
      badges: defs.map((d) => {
        const mine = awards.filter((a) => a.badgeCode === d.code);
        return {
          code: d.code,
          category: d.category,
          tier: d.tier,
          icon: d.icon,
          nameEn: d.nameEn,
          nameHi: d.nameHi,
          descriptionEn: d.descriptionEn,
          descriptionHi: d.descriptionHi,
          xp: d.xp,
          repeatable: d.repeatable,
          milestone: d.isMilestone,
          earned: mine.length > 0,
          times: mine.length,
          lastAwardedAt: mine[0]?.awardedAt ?? null,
          unseen: mine.some((a) => !a.seenAt),
          progress: mine.length && d.repeatable === 'once' ? null : progressOf(d.criteria as Criteria, facts),
        };
      }),
      streaks,
      recentXp: recent,
      personalRecords: type === 'athlete' ? await this.records(id) : [],
    };
  }

  /** The PR timeline: each record that beat a previous best, newest first, with the test's display data. */
  private async records(athleteId: string) {
    return rowsOf<{
      testCode: string;
      nameEn: string;
      nameHi: string;
      unit: string;
      decimals: number;
      direction: Direction;
      value: number;
      previousValue: number | null;
      setOn: string;
      isCurrent: boolean;
    }>(
      this.db,
      sql`select p.test_code "testCode", tv.name_en "nameEn", tv.name_hi "nameHi", tv.unit, tv.decimals, tv.direction,
          p.value, p.previous_value "previousValue", p.set_on::text "setOn", p.is_current "isCurrent"
        from personal_records p
        join lateral (select * from test_versions t where t.test_code = p.test_code order by t.version desc limit 1) tv on true
        where p.athlete_id = ${athleteId} and p.deleted_at is null and p.previous_value is not null
        order by p.set_on desc, p.test_code
        limit 50`,
    );
  }

  /** Marks the subject's awards as seen (after the celebration is shown). */
  async markSeen(user: AuthUser, type: Subject, id: string, now = new Date()) {
    const mine = await this.me(user).catch(() => null);
    if (mine?.subjectType !== type || mine.subjectId !== id) throw new ForbiddenError();
    const rows = await this.db
      .update(s.awards)
      .set({ seenAt: now })
      .where(and(eq(s.awards.subjectType, type), eq(s.awards.subjectId, id), isNull(s.awards.seenAt)))
      .returning({ id: s.awards.id });
    return { seen: rows.length };
  }

  /**
   * Record and category insights (P16-T04): for each test, the athlete's best this season, the gap to each
   * institution, district, state and national record of their age category and sex, and where they stand in
   * their district category (percentile and the gap to its best).
   */
  async insights(user: AuthUser, athleteId: string, now = new Date()) {
    await this.policy.assertAthlete(user, 'gamification.view', athleteId);
    const cfg = await this.settings();
    const handTiming = await this.config.get<Record<string, number>>('assessment.hand_timing_adjustment_s');
    const today = istToday(now);
    const season = seasonStartOn(today, cfg.seasonStart);
    const [a] = await rowsOf<{
      sex: string;
      dob: string;
      institutionId: string | null;
      districtId: string | null;
    }>(
      this.db,
      sql`select a.sex, a.date_of_birth::text dob, a.primary_institution_id "institutionId", i.district_id "districtId"
        from athletes a left join institutions i on i.id = a.primary_institution_id where a.id = ${athleteId}`,
    );
    if (!a) throw new NotFoundError('Athlete');
    const ageCategory = ageCategoryAt(
      decimalAge(a.dob, new Date(`${today}T00:00:00Z`)),
      cfg.policy.ageCategories,
    );
    type Row = {
      athleteId: string;
      testCode: string;
      value: number;
      adjusted: number | null;
      method: MeasurementMethod;
      on: string;
      dob: string;
      nameEn: string;
      nameHi: string;
      unit: string;
      decimals: number;
      direction: Direction;
    };
    // Counted results this season in the athlete's district, same sex (age category is filtered below).
    const rows = await rowsOf<Row>(
      this.db,
      sql`select r.athlete_id "athleteId", r.test_code "testCode", r.value, d.adjusted_value adjusted, r.method,
          r.measured_on::text "on", x.date_of_birth::text dob, tv.name_en "nameEn", tv.name_hi "nameHi", tv.unit,
          tv.decimals, tv.direction
        from results r
        join test_versions tv on tv.id = r.test_version_id and not tv.is_growth
        join athletes x on x.id = r.athlete_id and x.deleted_at is null and x.sex = ${a.sex}
        join institutions i on i.id = x.primary_institution_id and i.district_id = ${a.districtId}
        left join derived_scores d on d.result_id = r.id
        where r.status = 'valid' and not r.superseded and r.deleted_at is null and r.value is not null
          and (not r.exceptional or r.verification = 'verified')
          and r.measured_on between ${season}::date and ${today}::date`,
    );
    const asOf = new Date(`${today}T00:00:00Z`);
    const best = new Map<string, Map<string, Row & { v: number }>>();
    for (const r of rows) {
      if (ageCategoryAt(decimalAge(r.dob, asOf), cfg.policy.ageCategories) !== ageCategory) continue;
      const v = r.adjusted ?? adjustForMethod(r.value, r.method, r.testCode, handTiming, r.decimals);
      const t = best.get(r.testCode) ?? new Map();
      const cur = t.get(r.athleteId);
      if (!cur || (r.direction === 'lower' ? v < cur.v : v > cur.v)) t.set(r.athleteId, { ...r, v });
      best.set(r.testCode, t);
    }
    const records = await rowsOf<{
      testCode: string;
      scopeLevel: string;
      value: number;
      holderName: string | null;
      holderAthleteId: string | null;
      setOn: string | null;
      source: string;
    }>(
      this.db,
      sql`select test_code "testCode", scope_level "scopeLevel", value, holder_name "holderName",
          holder_athlete_id "holderAthleteId", set_on::text "setOn", source
        from records
        where age_category = ${ageCategory} and sex = ${a.sex} and test_code is not null and (
          (scope_level = 'institution' and scope_id = ${a.institutionId}) or
          (scope_level = 'district' and scope_id = ${a.districtId}) or scope_level in ('state', 'national'))`,
    );
    const order = ['institution', 'district', 'state', 'national'];
    const self = user.scopeLevel === 'self';
    const tests = [...best.entries()]
      .filter(([, m]) => m.has(athleteId))
      .map(([testCode, m]) => {
        const mine = m.get(athleteId)!;
        const others = [...m.values()].filter((x) => x.athleteId !== athleteId).map((x) => x.v);
        const all = [...m.values()].map((x) => x.v);
        const top = mine.direction === 'lower' ? Math.min(...all) : Math.max(...all);
        return {
          testCode,
          nameEn: mine.nameEn,
          nameHi: mine.nameHi,
          unit: mine.unit,
          decimals: mine.decimals,
          direction: mine.direction,
          best: { value: mine.v, on: mine.on },
          records: records
            .filter((r) => r.testCode === testCode)
            .sort((x, y) => order.indexOf(x.scopeLevel) - order.indexOf(y.scopeLevel))
            .map((r) => {
              const held = r.holderAthleteId === athleteId;
              return {
                scopeLevel: r.scopeLevel,
                value: r.value,
                holderName: held ? null : r.holderName && (self ? initialsName(r.holderName) : r.holderName),
                held,
                setOn: r.setOn,
                source: r.source,
                ...distanceTo(mine.v, r.value, mine.direction, mine.decimals),
              };
            }),
          category: {
            participants: m.size,
            percentile: percentileRank(mine.v, others, mine.direction),
            best: top,
            ...distanceTo(mine.v, top, mine.direction, mine.decimals),
          },
        };
      })
      .sort((x, y) => x.testCode.localeCompare(y.testCode));
    return { athleteId, ageCategory, sex: a.sex, seasonStart: season, tests };
  }
}
