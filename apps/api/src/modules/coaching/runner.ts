import { inArray, sql } from 'drizzle-orm';
import {
  addDays,
  descriptiveSummary,
  fitCoachIndex,
  istToday,
  recentPeriodEnds,
  type CoachCategory,
  type CoachObservation,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { ConfigService } from '../config/service';
import type { NotificationService } from '../notifications/service';
import type { InstitutionService } from '../registry/institutions';
import { istDate, rowsOf } from '../talent/sql';
import { coachFacts, type CoachAthleteFact } from './facts';

export interface CoachingThresholds {
  minAthletes: number;
  minExposureMonths: number;
  interval: number;
  probabilityThreshold: number;
  modelVersion: string;
}
export interface ReviewSettings {
  periodEnds: string[];
  windowMonths: number;
  historyPeriods: number;
  funnelLevels: number[];
}

export type InsufficientReason = 'few_athletes' | 'short_exposure';

/** The model behind one period's index, stored with every index row so the numbers can be reproduced. */
export interface ModelInfo {
  sigma: number;
  tauCoach: number;
  tauInstitution: number;
  beta: Record<string, number>;
  covariates: string[];
  iterations: number;
  converged: boolean;
  observations: number;
}

export interface RunResult {
  periodEnd: string;
  windowStart: string;
  units: number;
  categories: Record<CoachCategory, number>;
  model: ModelInfo | null;
}

/** ISO date `months` before `iso` (UTC calendar months). */
export function monthsBefore(iso: string, months: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : null);

/**
 * Computes the coach summaries for a review period (PRD §10.7, §15.8): the descriptive summary of each
 * coach and sport (FR-ANL-07) and the Coach Development Index (FR-ANL-11) from one model fitted over every
 * coach. A re-run of a period replaces its rows and keeps the date each was shared.
 */
export class CoachReviewRunner {
  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly notifications: NotificationService,
    private readonly institutions: InstitutionService,
  ) {}

  async settings() {
    const [thresholds, review, covariates, notesWindowDays] = await Promise.all([
      this.config.get<CoachingThresholds>('coaching.thresholds'),
      this.config.get<ReviewSettings>('coaching.review'),
      this.config.get<string[]>('coaching.covariates'),
      this.config.getNumber('coaching.notes_window_days'),
    ]);
    return { thresholds, review, covariates, notesWindowDays };
  }

  /** Period ends that should have summaries by `now` but do not, oldest first. */
  async due(now: Date): Promise<string[]> {
    const { review } = await this.settings();
    const ends = recentPeriodEnds(istToday(now), review.periodEnds, review.historyPeriods);
    if (!ends.length) return [];
    const have = await this.db
      .selectDistinct({ periodEnd: s.coachSummaries.periodEnd })
      .from(s.coachSummaries)
      .where(inArray(s.coachSummaries.periodEnd, ends));
    const done = new Set(have.map((h) => h.periodEnd));
    return ends.filter((e) => !done.has(e)).sort();
  }

  /** Daily job: compute every missing period; only the current period tells coaches their review is ready. */
  async tick(now: Date): Promise<RunResult[]> {
    const { review } = await this.settings();
    const [current] = recentPeriodEnds(istToday(now), review.periodEnds, 1);
    const out: RunResult[] = [];
    for (const periodEnd of await this.due(now))
      out.push(await this.run(periodEnd, now, periodEnd === current));
    return out;
  }

  async run(periodEnd: string, now: Date, notify = true): Promise<RunResult> {
    const { thresholds, review, covariates, notesWindowDays } = await this.settings();
    const windowStart = monthsBefore(periodEnd, review.windowMonths);
    const instIds = (await this.db.selectDistinct({ id: s.squads.institutionId }).from(s.squads)).map(
      (r) => r.id,
    );
    const indexes = await this.institutions.facilityIndexes(instIds);
    const facility = (institutionId: string, sportId: string) =>
      indexes.get(institutionId)?.find((x) => x.sportId === sportId)?.index ?? null;
    const facts = await coachFacts(this.db, windowStart, periodEnd, facility);

    const units = new Map<string, CoachAthleteFact[]>();
    for (const f of facts) {
      const key = `${f.coachId}:${f.sportId}`;
      units.set(key, [...(units.get(key) ?? []), f]);
    }
    const insufficient = new Map<string, InsufficientReason[]>();
    for (const [key, list] of units) {
      const withC = list.filter((f) => f.c !== null);
      const exposed = withC.filter((f) => f.exposureMonths >= thresholds.minExposureMonths);
      const reasons: InsufficientReason[] = [];
      if (withC.length < thresholds.minAthletes) reasons.push('few_athletes');
      else if (exposed.length < thresholds.minAthletes) reasons.push('short_exposure');
      insufficient.set(key, reasons);
    }

    const wanted = new Set(covariates);
    const observations: CoachObservation[] = facts
      .filter((f) => f.c !== null && f.exposureMonths > 0)
      .map((f) => ({
        athleteId: f.athleteId,
        coachKey: `${f.coachId}:${f.sportId}`,
        institutionId: f.institutionId,
        c: f.c!,
        x: Object.fromEntries(Object.entries(f.covariates).filter(([k]) => wanted.has(k))),
      }));
    const fit = observations.length
      ? fitCoachIndex(observations, {
          interval: thresholds.interval,
          probabilityThreshold: thresholds.probabilityThreshold,
          eligible: (key) => !insufficient.get(key)?.length,
        })
      : null;
    const model: ModelInfo | null = fit && {
      sigma: fit.sigma,
      tauCoach: fit.tauCoach,
      tauInstitution: fit.tauInstitution,
      beta: fit.beta,
      covariates: fit.covariates,
      iterations: fit.iterations,
      converged: fit.converged,
      observations: observations.length,
    };
    const effects = new Map(fit?.effects.map((e) => [e.coachKey, e]));
    const categories: Record<CoachCategory, number> = { above: 0, as_expected: 0, below: 0, insufficient: 0 };

    const created = await this.db.transaction(async (tx) => {
      const previous = await tx
        .select({
          coachId: s.coachSummaries.coachId,
          sportId: s.coachSummaries.sportId,
          sharedAt: s.coachSummaries.sharedAt,
        })
        .from(s.coachSummaries)
        .where(sql`${s.coachSummaries.periodEnd} = ${periodEnd}`);
      const sharedBefore = new Map(previous.map((p) => [`${p.coachId}:${p.sportId}`, p.sharedAt]));
      await tx.delete(s.coachSummaries).where(sql`${s.coachSummaries.periodEnd} = ${periodEnd}`);
      const defaultShare = addDays(now, notesWindowDays);
      const rows: (typeof s.coachSummaries.$inferInsert)[] = [];
      for (const [key, list] of units) {
        const [coachId, sportId] = key.split(':') as [string, string];
        const withC = list.filter((f) => f.c !== null);
        const reasons = insufficient.get(key)!;
        const desc = descriptiveSummary(
          withC.map((f) => ({ c: f.c!, exposureMonths: f.exposureMonths })),
          thresholds.interval,
        );
        const rated = list.reduce((a, f) => a + f.attendance.rated, 0);
        const baselines = list.map((f) => f.baselineZ).filter((z): z is number => z !== null);
        const ages = list.map((f) => f.age);
        const facilityValues = list
          .map((f) => f.covariates.facility_index)
          .filter((v): v is number => v !== null && v !== undefined);
        const groupSizes = list
          .map((f) => f.covariates.group_size)
          .filter((v): v is number => v !== null && v !== undefined);
        const context = {
          insufficientReasons: reasons,
          athletes: list.length,
          athletesWithProgress: withC.length,
          baseline: {
            mean: mean(baselines),
            shareBelowAverage: baselines.length
              ? baselines.filter((z) => z < 0).length / baselines.length
              : null,
          },
          age: {
            mean: mean(ages),
            min: ages.length ? Math.min(...ages) : null,
            max: ages.length ? Math.max(...ages) : null,
          },
          facilityIndex: mean(facilityValues),
          groupSize: mean(groupSizes),
          windowStart,
        };
        const common = {
          coachId,
          sportId,
          periodEnd,
          nAthletes: withC.length,
          exposureMonths: desc.exposureMonths,
          retention: list.length ? list.filter((f) => f.retained).length / list.length : null,
          attendance: rated ? list.reduce((a, f) => a + f.attendance.attended, 0) / rated : null,
          modelVersion: thresholds.modelVersion,
          sharedAt: sharedBefore.get(key) ?? defaultShare,
        };
        rows.push({
          ...common,
          kind: 'descriptive',
          estimate: desc.estimate,
          lower: desc.lower,
          upper: desc.upper,
          probabilityAbove: null,
          category: reasons.length ? 'insufficient' : 'as_expected',
          context,
        });
        const e = effects.get(key);
        const category: CoachCategory = e?.category ?? 'insufficient';
        categories[category]++;
        rows.push({
          ...common,
          kind: 'index',
          estimate: e?.estimate ?? null,
          lower: e?.lower ?? null,
          upper: e?.upper ?? null,
          probabilityAbove: e?.probabilityAbove ?? null,
          category,
          context: {
            ...context,
            adjustedMean: e?.adjustedMean ?? null,
            sd: e?.sd ?? null,
            influenceFlipped: e?.influenceFlipped ?? false,
            model,
          },
        });
      }
      for (let i = 0; i < rows.length; i += 500)
        await tx.insert(s.coachSummaries).values(rows.slice(i, i + 500));
      return [...units.keys()].filter((k) => !sharedBefore.has(k));
    });

    if (notify && created.length) {
      const coachIds = [...new Set(created.map((k) => k.split(':')[0]!))];
      const people = await rowsOf<{ id: string; user_id: string | null; institution_id: string | null }>(
        this.db,
        sql`select id, user_id, primary_institution_id institution_id from coaches where id in (${sql.join(
          coachIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`,
      );
      const until = istDate(addDays(now, notesWindowDays));
      for (const p of people)
        if (p.user_id)
          await this.notifications.notify(
            p.user_id,
            'coach_review_ready',
            () => ({ period: periodEnd.split('-').reverse().join('-'), deadline: until }),
            { institutionId: p.institution_id, link: '/coaching/me', data: { periodEnd } },
            this.db,
            now,
          );
    }
    return { periodEnd, windowStart, units: units.size, categories, model };
  }
}
