import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  addDays,
  cohortFlags,
  decimalAge,
  goalWeights,
  isoDate,
  istToday,
  normAt,
  relativeAgeQuarter,
  talentSignal,
  type CohortEntry,
  type TalentFacts,
  type TalentFlagRules,
  type TalentSignalSettings,
  type TalentWeights,
} from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { rowsOf } from './sql';
import { activeNorms, shortHash } from '../../jobs/analytics/settings';
import type { ConfigService } from '../config/service';

export interface TalentRunSummary {
  computedOn: string;
  athletes: number;
  signals: number;
  watchlist: number;
  version: string;
}

interface Settings {
  weights: TalentWeights;
  rules: TalentFlagRules;
  signal: TalentSignalSettings & { competitionWindowDays: number; runWeekday: number };
  compositeWeights: Record<string, Record<string, number>>;
  verificationWeights: Record<string, number>;
}

/**
 * The weekly talent run (PRD §10.6 step 1): every active athlete's signal from their latest goal-test
 * results, recent progress and weighted competition results, then the cohort flags. Unverified
 * exceptional test results never count (FR-TAL-01); flagged athletes join the watchlist.
 */
export class TalentRunner {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
  ) {}

  async settings(ex: DbOrTx = this.db): Promise<Settings> {
    const [weights, rules, signal, compositeWeights, verificationWeights] = await Promise.all([
      this.config.get<TalentWeights>('talent.weights', ex),
      this.config.get<TalentFlagRules>('talent.flags', ex),
      this.config.get<Settings['signal']>('talent.signal', ex),
      this.config.get<Record<string, Record<string, number>>>('analytics.composite_weights', ex),
      this.config.get<Record<string, number>>('competitions.verification_weights', ex),
    ]);
    return { weights, rules, signal, compositeWeights, verificationWeights };
  }

  /** The facts of the given athletes (all active ones when omitted) as of a date. */
  async facts(asOf: string, ex: DbOrTx = this.db, athleteIds?: string[]) {
    const cfg = await this.settings(ex);
    const norms = (await activeNorms(ex))?.rows ?? [];
    const only = athleteIds?.length
      ? sql`and a.id in (${sql.join(
          athleteIds.map((i) => sql`${i}`),
          sql`, `,
        )})`
      : sql``;
    const athletes = await rowsOf<{
      id: string;
      sex: string;
      dob: string;
      sportId: string | null;
      sportCode: string | null;
      cutoff: string | null;
      districtId: string | null;
      institutionId: string | null;
      firstEnrolled: string | null;
    }>(
      ex,
      sql`select a.id, a.sex, a.date_of_birth::text dob, a.primary_sport_id "sportId", sp.code "sportCode",
            sp.age_cutoff cutoff, i.district_id "districtId", a.primary_institution_id "institutionId",
            (select min(e.start_on)::text from enrolments e where e.athlete_id = a.id and e.deleted_at is null) "firstEnrolled"
          from athletes a
          left join sports sp on sp.id = a.primary_sport_id
          left join institutions i on i.id = a.primary_institution_id
          where a.status = 'active' and a.deleted_at is null ${only}`,
    );
    const ids = athletes.map((a) => a.id);
    if (!ids.length)
      return {
        cfg,
        facts: [] as (TalentFacts & { districtId: string | null; institutionId: string | null })[],
      };
    const idList = sql.join(
      ids.map((i) => sql`${i}`),
      sql`, `,
    );
    // Latest valid score per goal test. An exceptional result counts only once it is verified.
    const scores = await rowsOf<{
      athleteId: string;
      testCode: string;
      percentile: number;
      map: number | null;
      age: number;
      te: number;
    }>(
      ex,
      sql`select distinct on (d.athlete_id, d.test_code) d.athlete_id "athleteId", d.test_code "testCode",
            d.percentile, d.maturity_adjusted_percentile map, d.age_at_test age, tv.typical_error te
          from derived_scores d
          join results r on r.id = d.result_id
          join test_versions tv on tv.id = r.test_version_id
          where d.athlete_id in (${idList}) and r.status = 'valid' and not r.superseded and r.deleted_at is null
            and not tv.is_growth and r.measured_on <= ${asOf}
            and (not r.exceptional or r.verification = 'verified')
          order by d.athlete_id, d.test_code, r.measured_on desc, r.created_at desc`,
    );
    const cycles = await rowsOf<{ athleteId: string; c: number }>(
      ex,
      sql`select athlete_id "athleteId", composite_c c from progress_status
          where athlete_id in (${idList}) and composite_c is not null and cycle_end <= ${asOf} and deleted_at is null
          order by athlete_id, cycle_end`,
    );
    const since = isoDate(addDays(asOf, -cfg.signal.competitionWindowDays));
    const comps = await rowsOf<{ athleteId: string; percentile: number; verification: string }>(
      ex,
      sql`select cr.athlete_id "athleteId", (cr.normalised->>'percentile')::float percentile, cr.verification
          from competition_results cr join competitions c on c.id = cr.competition_id
          where cr.athlete_id in (${idList}) and cr.superseded = 0 and cr.deleted_at is null
            and cr.normalised->>'percentile' is not null and c.start_on between ${since} and ${asOf}`,
    );
    const maturity = await rowsOf<{ athleteId: string; offset: number; category: string }>(
      ex,
      sql`select distinct on (athlete_id) athlete_id "athleteId", offset_years "offset", category
          from maturity_estimates where athlete_id in (${idList}) and measured_on <= ${asOf}
          order by athlete_id, measured_on desc`,
    );
    const group = <T extends { athleteId: string }>(xs: T[]) => {
      const m = new Map<string, T[]>();
      for (const x of xs) m.set(x.athleteId, [...(m.get(x.athleteId) ?? []), x]);
      return m;
    };
    const byScores = group(scores);
    const byCycles = group(cycles);
    const byComps = group(comps);
    const byMaturity = new Map(maturity.map((m) => [m.athleteId, m]));
    const facts = athletes.map((a) => {
      const goals = goalWeights(cfg.compositeWeights, a.sportCode);
      const goalCodes = Object.keys(goals);
      const tests = (byScores.get(a.id) ?? [])
        .filter((t) => !goalCodes.length || goalCodes.includes(t.testCode))
        .map((t) => {
          const n = normAt(norms, t.testCode, a.sex, t.age);
          return {
            testCode: t.testCode,
            percentile: t.percentile,
            maturityAdjustedPercentile: t.map,
            zError: n && n.m > 0 && n.s > 0 ? t.te / (n.m * n.s) : 0,
          };
        });
      const m = byMaturity.get(a.id);
      return {
        athleteId: a.id,
        sportId: a.sportId,
        sex: a.sex,
        ageYears: decimalAge(a.dob, asOf),
        tests,
        cycleCs: (byCycles.get(a.id) ?? []).map((c) => c.c),
        competitions: (byComps.get(a.id) ?? []).map((c) => ({
          percentile: c.percentile,
          weight: cfg.verificationWeights[c.verification] ?? 0,
        })),
        maturityOffset: m?.offset ?? null,
        maturityCategory: m?.category ?? null,
        trainingAgeYears: a.firstEnrolled ? Math.max(0, decimalAge(a.firstEnrolled, asOf)) : null,
        relativeAgeQuarter: relativeAgeQuarter(a.dob, a.cutoff ?? '01-01'),
        districtId: a.districtId,
        institutionId: a.institutionId,
      };
    });
    return { cfg, facts };
  }

  /** Computes and stores every active athlete's signal; the previous ones stop being the latest. */
  async run(now = new Date()): Promise<TalentRunSummary> {
    const asOf = istToday(now);
    const { cfg, facts } = await this.facts(asOf);
    const version = `t-${shortHash(JSON.stringify([cfg.weights, cfg.rules, cfg.signal, cfg.verificationWeights]))}`;
    const signals = facts
      .map((f) => ({ f, sig: talentSignal(f, cfg.weights, cfg.rules, cfg.signal) }))
      .filter((x): x is { f: (typeof facts)[number]; sig: NonNullable<typeof x.sig> } => x.sig !== null);
    const entries: CohortEntry[] = signals.map(({ f, sig }) => ({
      athleteId: f.athleteId,
      sportId: f.sportId,
      sex: f.sex,
      ageYears: f.ageYears,
      signal: sig,
      trainingAgeYears: f.trainingAgeYears,
      maturityOffset: f.maturityOffset,
    }));
    const flags = cohortFlags(entries, cfg.rules, cfg.signal);
    let watchlist = 0;
    await this.db.transaction(async (tx) => {
      const ids = signals.map((x) => x.f.athleteId);
      for (let i = 0; i < ids.length; i += 500)
        await tx
          .update(s.talentSignals)
          .set({ isLatest: false, updatedAt: now })
          .where(
            and(
              inArray(s.talentSignals.athleteId, ids.slice(i, i + 500)),
              eq(s.talentSignals.isLatest, true),
            ),
          );
      const rows = signals.map(({ f, sig }) => {
        const fl = flags.get(f.athleteId) ?? [];
        if (fl.length) watchlist++;
        return {
          athleteId: f.athleteId,
          sportId: f.sportId,
          computedOn: asOf,
          signal: sig.signal,
          lower: sig.lower,
          upper: sig.upper,
          components: { ...sig.components },
          flags: fl,
          relativeAgeQuarter: f.relativeAgeQuarter,
          maturityCategory: f.maturityCategory,
          trainingAgeYears: f.trainingAgeYears === null ? null : Math.round(f.trainingAgeYears * 10) / 10,
          onWatchlist: fl.length > 0,
          version,
          isLatest: true,
        };
      });
      for (let i = 0; i < rows.length; i += 300)
        await tx.insert(s.talentSignals).values(rows.slice(i, i + 300));
    });
    return { computedOn: asOf, athletes: facts.length, signals: signals.length, watchlist, version };
  }

  /**
   * Whether the weekly run is due: the configured IST weekday, once that day; or any day when no signal has
   * ever been computed, so a new deployment does not wait up to a week for its first watchlist.
   */
  async due(now = new Date()): Promise<boolean> {
    const { signal } = await this.settings();
    const today = istToday(now);
    const [any] = await rowsOf<{ n: number }>(
      this.db,
      sql`select count(*)::int n from (select 1 from talent_signals limit 1) x`,
    );
    if (!any?.n) return true;
    if (new Date(`${today}T00:00:00Z`).getUTCDay() !== signal.runWeekday) return false;
    const [last] = await rowsOf<{ n: number }>(
      this.db,
      sql`select count(*)::int n from talent_signals where computed_on = ${today}`,
    );
    return (last?.n ?? 0) === 0;
  }
}
