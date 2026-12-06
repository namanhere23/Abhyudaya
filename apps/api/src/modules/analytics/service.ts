import { and, asc, desc, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import {
  ageCategoryAt,
  decimalAge,
  focusAreas,
  istToday,
  relativeAgeQuarter,
  type Condition,
  type MetricExplanationInput,
  type Sex,
  type MetricBand,
  type StatusThresholds,
} from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import { NotFoundError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import { activeNorms } from '../../jobs/analytics/settings';
import { metricGap, testGap, type BenchmarkPolicy } from './benchmarks';

const CAP = 'analytics.view';

/**
 * Reads of the analytics the run job stores: status, the four metrics, test percentiles with gaps and
 * focus areas, maturity, and the provenance behind every number (FR-ANL-09).
 */
export class AnalyticsService {
  constructor(
    private readonly db: DbOrTx,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
  ) {}

  private async athlete(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, CAP, athleteId);
    const [a] = await this.db
      .select({ id: s.athletes.id, sex: s.athletes.sex, dateOfBirth: s.athletes.dateOfBirth })
      .from(s.athletes)
      .where(eq(s.athletes.id, athleteId));
    const [sport] = await this.db
      .select({ id: s.sports.id, code: s.sports.code })
      .from(s.enrolments)
      .innerJoin(s.sports, eq(s.sports.id, s.enrolments.sportId))
      .where(
        and(
          eq(s.enrolments.athleteId, athleteId),
          eq(s.enrolments.status, 'active'),
          isNull(s.enrolments.deletedAt),
        ),
      )
      .orderBy(desc(s.enrolments.isPrimary), desc(s.enrolments.startOn))
      .limit(1);
    return { ...a!, sportId: sport?.id ?? null, sportCode: sport?.code ?? null };
  }

  /** The four metrics, latest score each, with band, trend and the next metric level. */
  async metrics(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, CAP, athleteId);
    return this.metricSummaries(athleteId);
  }

  private async metricSummaries(athleteId: string) {
    const [defs, bands, policy] = await Promise.all([
      this.db
        .select()
        .from(s.metricDefinitions)
        .where(eq(s.metricDefinitions.active, true))
        .orderBy(asc(s.metricDefinitions.displayOrder)),
      this.config.get<MetricBand[]>('metrics.bands'),
      this.config.get<BenchmarkPolicy>('benchmarks.policy'),
    ]);
    const ms = s.metricScores;
    const latest = await this.db
      .selectDistinctOn([ms.metricCode])
      .from(ms)
      .where(and(eq(ms.athleteId, athleteId), isNull(ms.deletedAt)))
      .orderBy(ms.metricCode, desc(ms.asOf));
    return defs.map((d) => {
      const m = latest.find((x) => x.metricCode === d.code);
      const band = bands.find((b) => b.code === m?.band) ?? null;
      const explanation = (m?.explanation ?? {}) as { trend?: unknown; provisional?: boolean };
      return {
        id: m?.id ?? null,
        code: d.code,
        nameEn: d.nameEn,
        nameHi: d.nameHi,
        descriptionEn: d.descriptionEn,
        descriptionHi: d.descriptionHi,
        icon: d.icon,
        colorToken: d.colorToken,
        score: m?.score ?? null,
        band: band ? { code: band.code, en: band.en, hi: band.hi } : null,
        coverage: m?.coverage ?? 0,
        asOf: m?.asOf ?? null,
        provisional: explanation.provisional ?? false,
        trend: (explanation.trend ?? null) as {
          slopePerYear: number | null;
          cycles: number;
          direction: 'up' | 'down' | 'flat' | null;
          reliable: boolean;
        } | null,
        nextLevel: metricGap(m?.score ?? null, policy),
      };
    });
  }

  /** One metric: definition, history per cycle, the latest explanation with its inputs, and its levels. */
  async metric(user: AuthUser, athleteId: string, code: string) {
    await this.policy.assertAthlete(user, CAP, athleteId);
    const [def] = await this.db.select().from(s.metricDefinitions).where(eq(s.metricDefinitions.code, code));
    if (!def) throw new NotFoundError('Metric');
    const ms = s.metricScores;
    const history = await this.db
      .select()
      .from(ms)
      .where(and(eq(ms.athleteId, athleteId), eq(ms.metricCode, code), isNull(ms.deletedAt)))
      .orderBy(asc(ms.asOf));
    const summary = (await this.metricSummaries(athleteId)).find((m) => m.code === code)!;
    const latest = history[history.length - 1];
    const policy = await this.config.get<BenchmarkPolicy>('benchmarks.policy');
    return {
      ...summary,
      history: history.map((h) => ({
        id: h.id,
        asOf: h.asOf,
        score: h.score,
        band: h.band,
        coverage: h.coverage,
      })),
      explanation: latest ? await this.withTestNames(latest.explanation) : null,
      configVersion: latest?.configVersion ?? null,
      levels: policy.metricLevels.map((l) => ({ ...l, reached: (latest?.score ?? -1) >= l.score })),
    };
  }

  /** Everything the Performance tab shows. */
  async overview(user: AuthUser, athleteId: string) {
    const a = await this.athlete(user, athleteId);
    const ps = s.progressStatus;
    const history = await this.db
      .select()
      .from(ps)
      .where(and(eq(ps.athleteId, athleteId), isNull(ps.deletedAt)))
      .orderBy(asc(ps.cycleEnd));
    const status = history.find((h) => h.isLatest) ?? history[history.length - 1] ?? null;
    const metrics = await this.metricSummaries(athleteId);
    const tests = await this.testScores(a, status?.compositeC ?? null);
    const [rules, cutoff, maturityCfg] = await Promise.all([
      this.db
        .select()
        .from(s.focusAreaRules)
        .where(eq(s.focusAreaRules.active, true))
        .orderBy(asc(s.focusAreaRules.code)),
      this.config.get<string>('analytics.relative_age_cutoff'),
      this.config.get<{ ageMin: number; ageMax: number }>('analytics.maturity'),
    ]);
    const facts: Record<string, number | null> = {};
    for (const m of metrics) facts[`metric.${m.code}.score`] = m.score;
    for (const t of tests) facts[`test.${t.testCode}.percentile`] = t.percentile;
    const [maturity] = await this.db
      .select()
      .from(s.maturityEstimates)
      .where(eq(s.maturityEstimates.athleteId, athleteId))
      .orderBy(desc(s.maturityEstimates.measuredOn))
      .limit(1);
    const ageNow = decimalAge(a.dateOfBirth, new Date());
    const inputs = (status?.inputs ?? {}) as Record<string, unknown>;
    return {
      athleteId,
      sportCode: a.sportCode,
      status: status && {
        id: status.id,
        status: status.status,
        reasons: status.reasons,
        ruleVersion: status.ruleVersion,
        cycleEnd: status.cycleEnd,
        statusDate: (inputs.statusDate as string | undefined) ?? status.cycleEnd,
        compositeC: status.compositeC,
        compositeSe: (inputs.compositeSe as number | null | undefined) ?? null,
        cByTest: status.cByTest,
      },
      statusHistory: history.map((h) => ({
        id: h.id,
        cycleEnd: h.cycleEnd,
        status: h.status,
        compositeC: h.compositeC,
      })),
      metrics,
      tests,
      focusAreas: focusAreas(
        rules.map((r) => ({ ...r, condition: r.condition as Condition })),
        a.sportCode,
        facts,
      ),
      // Shown only inside the equations' validated range (FR-ANL-04).
      maturity:
        maturity && ageNow >= maturityCfg.ageMin && ageNow <= maturityCfg.ageMax + 1
          ? {
              measuredOn: maturity.measuredOn,
              offsetYears: maturity.offsetYears,
              errorYears: maturity.errorYears,
              method: maturity.method,
              category: maturity.category,
            }
          : null,
      relativeAge: { quarter: relativeAgeQuarter(a.dateOfBirth, cutoff), cutoff },
    };
  }

  /** Latest percentile per test with its gap to the next benchmark level. */
  private async testScores(
    a: { id: string; sex: Sex; dateOfBirth: string; sportId: string | null },
    compositeC: number | null,
  ) {
    const d = s.derivedScores;
    const rows = await this.db
      .selectDistinctOn([d.testCode], {
        derivedId: d.id,
        resultId: d.resultId,
        testCode: d.testCode,
        value: d.adjustedValue,
        percentile: d.percentile,
        z: d.z,
        maturityAdjustedPercentile: d.maturityAdjustedPercentile,
        provisional: d.provisional,
        normVersion: d.normVersion,
        ageAtTest: d.ageAtTest,
        measuredOn: s.results.measuredOn,
        nameEn: s.testVersions.nameEn,
        nameHi: s.testVersions.nameHi,
        unit: s.testVersions.unit,
        direction: s.testVersions.direction,
        decimals: s.testVersions.decimals,
        isGrowth: s.testVersions.isGrowth,
        sortOrder: s.testVersions.sortOrder,
      })
      .from(d)
      .innerJoin(s.results, eq(s.results.id, d.resultId))
      .innerJoin(s.testVersions, eq(s.testVersions.id, s.results.testVersionId))
      .where(eq(d.athleteId, a.id))
      .orderBy(d.testCode, desc(s.results.measuredOn), desc(s.results.createdAt));
    const norms = await activeNorms(this.db);
    const [policy, projection, thresholds] = await Promise.all([
      this.config.get<BenchmarkPolicy>('benchmarks.policy'),
      this.config.get<{ spread: number; maxYears: number }>('benchmarks.projection'),
      this.config.get<StatusThresholds>('analytics.status.thresholds'),
    ]);
    const today = istToday();
    const b = s.benchmarks;
    const committee = await this.db
      .select()
      .from(b)
      .where(
        and(
          eq(b.sex, a.sex),
          a.sportId ? or(eq(b.sportId, a.sportId), isNull(b.sportId)) : isNull(b.sportId),
          inArray(b.testCode, rows.map((r) => r.testCode).concat([''])),
          lte(b.validFrom, today),
          or(isNull(b.validTo), gte(b.validTo, today)),
        ),
      );
    const ageNow = decimalAge(a.dateOfBirth, new Date());
    return rows
      .sort((x, y) => x.sortOrder - y.sortOrder)
      .map(({ sortOrder: _sort, ...r }) => {
        const gap = r.isGrowth
          ? null
          : testGap(
              {
                testCode: r.testCode,
                direction: r.direction,
                decimals: r.decimals,
                value: r.value,
                sex: a.sex,
                age: ageNow,
                levels: committee
                  .filter(
                    (c) =>
                      c.testCode === r.testCode &&
                      c.ageCategory === ageCategoryAt(ageNow, policy.ageCategories),
                  )
                  .map((c) => ({ level: c.level, order: c.levelOrder, value: c.value, source: c.source })),
              },
              {
                norms: norms?.rows ?? [],
                normVersion: norms?.version ?? '',
                policy,
                compositeC,
                projection,
                stallC: thresholds.stalledC,
              },
            );
        return { ...r, gap };
      });
  }

  /**
   * The provenance of one stored number (FR-ANL-09): a result's percentile, a status or a metric score,
   * with the inputs, method and versions that produced it.
   */
  async explain(user: AuthUser, id: string) {
    const [derived] = await this.db
      .select()
      .from(s.derivedScores)
      .where(or(eq(s.derivedScores.id, id), eq(s.derivedScores.resultId, id)));
    if (derived) {
      await this.policy.assertAthlete(user, CAP, derived.athleteId);
      const [result] = await this.db
        .select({
          value: s.results.value,
          method: s.results.method,
          measuredOn: s.results.measuredOn,
          unit: s.results.unit,
          nameEn: s.testVersions.nameEn,
          nameHi: s.testVersions.nameHi,
          direction: s.testVersions.direction,
        })
        .from(s.results)
        .innerJoin(s.testVersions, eq(s.testVersions.id, s.results.testVersionId))
        .where(eq(s.results.id, derived.resultId));
      return {
        kind: 'percentile' as const,
        id: derived.id,
        athleteId: derived.athleteId,
        value: derived.percentile,
        method: 'lms_percentile',
        versions: { normVersion: derived.normVersion } as Record<string, string>,
        computedAt: derived.updatedAt.toISOString(),
        details: { ...derived, updatedAt: undefined, createdAt: undefined, result: result ?? null },
      };
    }
    const [status] = await this.db.select().from(s.progressStatus).where(eq(s.progressStatus.id, id));
    if (status) {
      await this.policy.assertAthlete(user, CAP, status.athleteId);
      return {
        kind: 'status' as const,
        id: status.id,
        athleteId: status.athleteId,
        value: status.compositeC,
        method: 'conditional_progress_composite',
        versions: { ruleVersion: status.ruleVersion } as Record<string, string>,
        computedAt: status.updatedAt.toISOString(),
        details: {
          status: status.status,
          reasons: status.reasons,
          cycleEnd: status.cycleEnd,
          cByTest: status.cByTest,
          inputs: status.inputs,
        },
      };
    }
    const [metric] = await this.db.select().from(s.metricScores).where(eq(s.metricScores.id, id));
    if (metric) {
      await this.policy.assertAthlete(user, CAP, metric.athleteId);
      return {
        kind: 'metric' as const,
        id: metric.id,
        athleteId: metric.athleteId,
        value: metric.score,
        method: 'weighted_percentile',
        versions: { configVersion: metric.configVersion } as Record<string, string>,
        computedAt: metric.updatedAt.toISOString(),
        details: {
          metricCode: metric.metricCode,
          asOf: metric.asOf,
          coverage: metric.coverage,
          band: metric.band,
          explanation: await this.withTestNames(metric.explanation),
        },
      };
    }
    throw new NotFoundError('Calculation');
  }

  /** Adds test names to an explanation's inputs and missing tests, for display. */
  private async withTestNames(explanation: Record<string, unknown>) {
    const ex = explanation as { inputs?: MetricExplanationInput[]; missing?: string[] };
    const codes = [...(ex.inputs ?? []).map((i) => i.testCode), ...(ex.missing ?? [])];
    const names = codes.length
      ? await this.db
          .selectDistinctOn([s.testVersions.testCode], {
            code: s.testVersions.testCode,
            nameEn: s.testVersions.nameEn,
            nameHi: s.testVersions.nameHi,
            unit: s.testVersions.unit,
          })
          .from(s.testVersions)
          .where(inArray(s.testVersions.testCode, codes))
          .orderBy(s.testVersions.testCode, desc(s.testVersions.version))
      : [];
    const by = new Map(names.map((n) => [n.code, n]));
    return {
      ...explanation,
      inputs: (ex.inputs ?? []).map((i) => ({
        ...i,
        nameEn: by.get(i.testCode)?.nameEn ?? i.testCode,
        nameHi: by.get(i.testCode)?.nameHi ?? i.testCode,
        unit: by.get(i.testCode)?.unit ?? '',
      })),
      missing: (ex.missing ?? []).map((c) => ({
        testCode: c,
        nameEn: by.get(c)?.nameEn ?? c,
        nameHi: by.get(c)?.nameHi ?? c,
      })),
    };
  }

  /** Recent analytics runs, newest first (admin console). */
  async runs(limit = 20) {
    return this.db.select().from(s.analyticsRuns).orderBy(desc(s.analyticsRuns.startedAt)).limit(limit);
  }
}
