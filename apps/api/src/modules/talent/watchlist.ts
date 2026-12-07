import { sql, type SQL } from 'drizzle-orm';
import {
  addDays,
  decimalAge,
  isoDate,
  istToday,
  makeup,
  relativeAgeQuarter,
  type MakeupItem,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { asDate, rowsOf } from './sql';
import { NotFoundError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { TalentRunner } from './signals';

const VIEW = 'talent.nominate';

export interface WatchlistQuery {
  sportId?: string;
  sex?: 'F' | 'M' | 'X';
  ageMin?: number;
  ageMax?: number;
  districtId?: string;
  institutionId?: string;
  minSignal?: number;
  flag?: string;
}

/**
 * The watchlist (FR-TAL-01): athletes whose latest signal raised a flag, athletes nominated by a coach and
 * athletes a reviewer chose to monitor or invite. Each entry carries the components, the interval, relative
 * age, maturity, training age and how many competition results are verified.
 */
export class Watchlist {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly runner: TalentRunner,
  ) {}

  /** Athletes in scope matching the filters (the eligible pool), as a SQL condition on `a`. */
  private async eligible(user: AuthUser, q: WatchlistQuery, asOf: string): Promise<SQL> {
    const scope = await this.policy.athleteFilter(user, VIEW);
    const parts: SQL[] = [
      sql`a.status = 'active'`,
      sql`a.deleted_at is null`,
      sql`a.id in (select ${s.athletes.id} from ${s.athletes} where ${scope})`,
    ];
    if (q.sportId) parts.push(sql`a.primary_sport_id = ${q.sportId}`);
    if (q.sex) parts.push(sql`a.sex = ${q.sex}`);
    if (q.ageMin !== undefined)
      parts.push(sql`a.date_of_birth <= ${isoDate(addDays(asOf, -Math.round(q.ageMin * 365.2425)))}`);
    if (q.ageMax !== undefined)
      parts.push(sql`a.date_of_birth > ${isoDate(addDays(asOf, -Math.round((q.ageMax + 1) * 365.2425)))}`);
    if (q.districtId) parts.push(sql`i.district_id = ${q.districtId}`);
    if (q.institutionId) parts.push(sql`a.primary_institution_id = ${q.institutionId}`);
    return sql.join(parts, sql` and `);
  }

  async list(user: AuthUser, q: WatchlistQuery) {
    const asOf = istToday();
    const where = await this.eligible(user, q, asOf);
    const rows = await rowsOf<{
      athleteId: string;
      humanId: string;
      nameEn: string;
      nameHi: string | null;
      sex: string;
      dob: string;
      sportName: string | null;
      sportNameHi: string | null;
      institutionName: string | null;
      institutionNameHi: string | null;
      districtId: string | null;
      districtName: string | null;
      signal: number | null;
      lower: number | null;
      upper: number | null;
      components: Record<string, number | null> | null;
      flags: string[] | null;
      relativeAgeQuarter: number | null;
      maturityCategory: string | null;
      trainingAgeYears: number | null;
      computedOn: string | null;
      nominations: number;
      lastAction: string | null;
      lastActionAt: Date | null;
      verified: number;
      unverified: number;
    }>(
      this.db,
      sql`select a.id "athleteId", a.human_id "humanId", a.name_en "nameEn", a.name_hi "nameHi", a.sex,
            a.date_of_birth::text dob, sp.name "sportName", sp.name_hi "sportNameHi",
            i.name "institutionName", i.name_hi "institutionNameHi", i.district_id "districtId", d.name "districtName",
            t.signal, t.lower, t.upper, t.components, t.flags, t.relative_age_quarter "relativeAgeQuarter",
            t.maturity_category "maturityCategory", t.training_age_years "trainingAgeYears", t.computed_on::text "computedOn",
            (select count(*)::int from nominations n where n.athlete_id = a.id and n.status <> 'acknowledged') +
              (select count(*)::int from nominations n where n.athlete_id = a.id and n.status = 'acknowledged'
                and not exists (select 1 from watchlist_actions w where w.athlete_id = a.id and w.created_at > n.created_at)) nominations,
            la.action "lastAction", la.created_at "lastActionAt",
            (select count(*)::int from competition_results cr where cr.athlete_id = a.id and cr.superseded = 0
              and cr.deleted_at is null and cr.verification = 'verified') verified,
            (select count(*)::int from competition_results cr where cr.athlete_id = a.id and cr.superseded = 0
              and cr.deleted_at is null and cr.verification in ('unverified', 'evidence_attached')) unverified
          from athletes a
          left join institutions i on i.id = a.primary_institution_id
          left join districts d on d.id = i.district_id
          left join sports sp on sp.id = a.primary_sport_id
          left join talent_signals t on t.athlete_id = a.id and t.is_latest
          left join lateral (select w.action, w.created_at from watchlist_actions w where w.athlete_id = a.id
            order by w.created_at desc limit 1) la on true
          where ${where}
            and (t.on_watchlist
              or exists (select 1 from nominations n where n.athlete_id = a.id and n.status <> 'acknowledged')
              or la.action in ('monitor', 'invite'))
            and (la.action is distinct from 'not_now' or exists (select 1 from nominations n
              where n.athlete_id = a.id and n.created_at > la.created_at))
          order by t.signal desc nulls last, a.name_en`,
    );
    return rows
      .filter((r) => q.minSignal === undefined || (r.signal ?? -1) >= q.minSignal)
      .filter((r) => !q.flag || (r.flags ?? []).includes(q.flag))
      .map(({ dob, ...r }) => ({
        ...r,
        lastActionAt: asDate(r.lastActionAt),
        age: Math.floor(decimalAge(dob, asOf) * 10) / 10,
        flags: r.flags ?? [],
        components: r.components ?? { performance: null, progress: null, competition: null },
      }));
  }

  /** Make-up of the watchlist against the eligible pool in scope (FR-TAL-05). */
  async makeup(user: AuthUser, q: WatchlistQuery) {
    const asOf = istToday();
    const where = await this.eligible(user, q, asOf);
    const pool = await rowsOf<MakeupItem & { athleteId: string; dob: string; cutoff: string | null }>(
      this.db,
      sql`select a.id "athleteId", a.sex, i.district_id "districtId", a.date_of_birth::text dob, sp.age_cutoff cutoff,
            (select m.category from maturity_estimates m where m.athlete_id = a.id order by m.measured_on desc limit 1) "maturityCategory"
          from athletes a left join institutions i on i.id = a.primary_institution_id
          left join sports sp on sp.id = a.primary_sport_id
          where ${where}`,
    );
    const items = pool.map((p) => ({
      ...p,
      relativeAgeQuarter: relativeAgeQuarter(p.dob, p.cutoff ?? '01-01'),
    }));
    const listed = new Set((await this.list(user, q)).map((r) => r.athleteId));
    return {
      pool: items.length,
      shortlist: listed.size,
      makeup: makeup(
        items,
        items.filter((i) => listed.has(i.athleteId)),
      ),
    };
  }

  /** The evidence behind an athlete's signal (FR-TAL-01): what counted, what did not, and the history. */
  async evidence(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, VIEW, athleteId);
    const asOf = istToday();
    const [a] = await rowsOf<{
      id: string;
      humanId: string;
      nameEn: string;
      nameHi: string | null;
      sex: string;
      dob: string;
      sportName: string | null;
      sportNameHi: string | null;
      institutionName: string | null;
      districtName: string | null;
    }>(
      this.db,
      sql`select a.id, a.human_id "humanId", a.name_en "nameEn", a.name_hi "nameHi", a.sex, a.date_of_birth::text dob,
            sp.name "sportName", sp.name_hi "sportNameHi", i.name "institutionName", d.name "districtName"
          from athletes a left join sports sp on sp.id = a.primary_sport_id
          left join institutions i on i.id = a.primary_institution_id left join districts d on d.id = i.district_id
          where a.id = ${athleteId}`,
    );
    if (!a) throw new NotFoundError('Athlete');
    const history = await rowsOf<{
      computedOn: string;
      signal: number;
      lower: number;
      upper: number;
      flags: string[];
    }>(
      this.db,
      sql`select computed_on::text "computedOn", signal, lower, upper, flags from talent_signals
          where athlete_id = ${athleteId} order by computed_on desc, created_at desc limit 12`,
    );
    const [latest] = await rowsOf<{
      components: Record<string, number | null>;
      relativeAgeQuarter: number | null;
      maturityCategory: string | null;
      trainingAgeYears: number | null;
      version: string;
    }>(
      this.db,
      sql`select components, relative_age_quarter "relativeAgeQuarter", maturity_category "maturityCategory",
            training_age_years "trainingAgeYears", version from talent_signals where athlete_id = ${athleteId} and is_latest`,
    );
    const { facts, cfg } = await this.runner.facts(asOf, this.db, [athleteId]);
    const tests = await rowsOf<{
      testCode: string;
      nameEn: string;
      nameHi: string;
      measuredOn: string;
      value: number;
      unit: string;
      percentile: number | null;
      map: number | null;
      exceptional: boolean;
      verification: string;
      counted: boolean;
    }>(
      this.db,
      sql`select distinct on (r.test_code) r.test_code "testCode", tv.name_en "nameEn", tv.name_hi "nameHi",
            r.measured_on::text "measuredOn", r.value, r.unit, d.percentile, d.maturity_adjusted_percentile map,
            r.exceptional, r.verification, (not r.exceptional or r.verification = 'verified') counted
          from results r join test_versions tv on tv.id = r.test_version_id
          left join derived_scores d on d.result_id = r.id
          where r.athlete_id = ${athleteId} and r.status = 'valid' and not r.superseded and r.deleted_at is null and not tv.is_growth
          order by r.test_code, r.measured_on desc, r.created_at desc`,
    );
    const competitions = await rowsOf<{
      id: string;
      competitionName: string;
      startOn: string;
      eventName: string;
      rank: number | null;
      percentile: number | null;
      verification: string;
    }>(
      this.db,
      sql`select cr.id, c.name "competitionName", c.start_on::text "startOn", e.name "eventName", cr.rank,
            (cr.normalised->>'percentile')::float percentile, cr.verification
          from competition_results cr join competitions c on c.id = cr.competition_id
          join sport_events e on e.id = cr.event_id
          where cr.athlete_id = ${athleteId} and cr.superseded = 0 and cr.deleted_at is null
          order by c.start_on desc limit 20`,
    );
    const nominations = await rowsOf<{
      id: string;
      reason: string;
      status: string;
      byName: string | null;
      createdAt: Date;
      dueAt: Date;
    }>(
      this.db,
      sql`select n.id, n.reason, n.status, u.display_name "byName", n.created_at "createdAt", n.due_at "dueAt"
          from nominations n left join users u on u.id = n.nominated_by where n.athlete_id = ${athleteId} order by n.created_at desc`,
    );
    const actions = await rowsOf<{
      id: string;
      action: string;
      reason: string;
      byName: string | null;
      createdAt: Date;
    }>(
      this.db,
      sql`select w.id, w.action, w.reason, u.display_name "byName", w.created_at "createdAt"
          from watchlist_actions w left join users u on u.id = w.by_user_id where w.athlete_id = ${athleteId} order by w.created_at desc`,
    );
    return {
      athlete: { ...a, age: Math.floor(decimalAge(a.dob, asOf) * 10) / 10 },
      latest: latest ? { ...latest, ...history[0]! } : null,
      history,
      weights: { ...cfg.weights } as Record<string, unknown>,
      progressCycles: facts[0]?.cycleCs.slice(-cfg.signal.progressCycles) ?? [],
      tests: tests.map((t) => ({ ...t, percentile: t.map ?? t.percentile })),
      competitions: competitions.map((c) => ({ ...c, weight: cfg.verificationWeights[c.verification] ?? 0 })),
      nominations: nominations.map((n) => ({ ...n, createdAt: asDate(n.createdAt), dueAt: asDate(n.dueAt) })),
      actions: actions.map((a) => ({ ...a, createdAt: asDate(a.createdAt) })),
    };
  }
}
