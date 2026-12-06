import { and, eq, gte, inArray, isNull, lte, notInArray, sql } from 'drizzle-orm';
import { daysBetween, digitPreference, dqScore, identicalShare, type DqWeights } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { ConfigService } from '../../modules/config/service';
import type { LoadedResult } from './facts';

/** Issue kinds the run detects itself, and so may also resolve once they are no longer found. */
export const DQ_KINDS = ['digit_preference', 'identical_values', 'implausible_improvement'] as const;

interface Issue {
  kind: (typeof DQ_KINDS)[number];
  severity: 'low' | 'medium' | 'high';
  institutionId: string | null;
  subjectType: string;
  subjectId: string | null;
  fingerprint: string;
  details: Record<string, unknown>;
}

interface Checks {
  improvementTypicalErrors: number;
  improvementWindowDays: number;
  digitPreferenceP: number;
  identicalValueShare: number;
}
interface Period {
  days: number;
  timelyDays: number;
  minDigitN: number;
  minIdenticalN: number;
}

/**
 * Data-quality checks and the Institution Data Quality Score (PRD §15.10, FR-ANL-05) over the configured
 * period ending on `asOf`. Issues are keyed by a fingerprint, so a rerun updates rather than duplicates them,
 * a dismissed issue stays dismissed, and an issue no longer found is resolved.
 */
export async function runDataQuality(
  tx: DbOrTx,
  config: ConfigService,
  asOf: string,
  results: readonly LoadedResult[],
  institutionOf: ReadonlyMap<string, string | null>,
): Promise<{ issues: number; resolved: number; institutions: number }> {
  const [checks, period, weights] = await Promise.all([
    config.get<Checks>('analytics.dq.checks', tx),
    config.get<Period>('analytics.dq.period', tx),
    config.get<DqWeights>('analytics.dq.weights', tx),
  ]);
  const from = isoMinus(asOf, period.days);
  const inPeriod = results.filter((r) => r.measuredOn >= from && r.measuredOn <= asOf);
  const instOf = (r: LoadedResult) => institutionOf.get(r.athleteId) ?? null;
  const issues: Issue[] = [];

  // Digit preference per institution and test.
  const byInstTest = group(inPeriod, (r) => `${instOf(r)}|${r.testCode}`);
  for (const [key, xs] of byInstTest) {
    const [inst, test] = key.split('|') as [string, string];
    const dp = digitPreference(
      xs.map((x) => x.rawValue),
      xs[0]!.decimals,
      period.minDigitN,
    );
    if (dp && dp.pValue < checks.digitPreferenceP)
      issues.push({
        kind: 'digit_preference',
        severity: 'medium',
        institutionId: inst === 'null' ? null : inst,
        subjectType: 'test',
        subjectId: null,
        fingerprint: `digit_preference:${inst}:${test}`,
        details: {
          testCode: test,
          n: dp.n,
          counts: dp.counts,
          chiSquare: dp.chiSquare,
          pValue: dp.pValue,
          from,
          to: asOf,
        },
      });
  }

  // Identical values across athletes at one test day.
  for (const [key, xs] of group(
    inPeriod.filter((r) => r.eventId),
    (r) => `${r.eventId}|${r.testCode}`,
  )) {
    if (xs.length < period.minIdenticalN) continue;
    const share = identicalShare(xs.map((x) => x.rawValue));
    if (share.share >= checks.identicalValueShare)
      issues.push({
        kind: 'identical_values',
        severity: 'medium',
        institutionId: instOf(xs[0]!),
        subjectType: 'assessment_event',
        subjectId: xs[0]!.eventId,
        fingerprint: `identical_values:${key.replace('|', ':')}`,
        details: {
          testCode: xs[0]!.testCode,
          value: share.value,
          share: round(share.share, 3),
          n: xs.length,
        },
      });
  }

  // Improvement too large to be real within a short window.
  for (const xs of group(results, (r) => `${r.athleteId}|${r.testCode}`).values()) {
    for (let i = 1; i < xs.length; i++) {
      const [a, b] = [xs[i - 1]!, xs[i]!];
      if (b.measuredOn < from || daysBetween(a.measuredOn, b.measuredOn) > checks.improvementWindowDays)
        continue;
      const gain = (b.value - a.value) * (b.direction === 'lower' ? -1 : 1);
      if (gain > checks.improvementTypicalErrors * b.typicalError)
        issues.push({
          kind: 'implausible_improvement',
          severity: 'high',
          institutionId: instOf(b),
          subjectType: 'result',
          subjectId: b.id,
          fingerprint: `implausible_improvement:${b.id}`,
          details: {
            testCode: b.testCode,
            athleteId: b.athleteId,
            previous: a.value,
            value: b.value,
            days: daysBetween(a.measuredOn, b.measuredOn),
            typicalErrors: round(gain / b.typicalError, 1),
          },
        });
    }
  }

  const dq = s.dqIssues;
  for (const issue of issues)
    await tx
      .insert(dq)
      .values(issue)
      .onConflictDoUpdate({
        target: dq.fingerprint,
        set: {
          details: sql`excluded.details`,
          severity: sql`excluded.severity`,
          status: sql`case when ${dq.status} = 'dismissed' then 'dismissed' else 'open' end`,
          resolvedAt: sql`case when ${dq.status} = 'dismissed' then ${dq.resolvedAt} else null end`,
          updatedAt: new Date(),
        },
      });
  const found = issues.map((i) => i.fingerprint);
  const resolved = await tx
    .update(dq)
    .set({
      status: 'resolved',
      resolvedAt: new Date(),
      resolution: 'no_longer_detected',
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(dq.status, 'open'),
        inArray(dq.kind, [...DQ_KINDS]),
        found.length ? notInArray(dq.fingerprint, found) : undefined,
      ),
    )
    .returning({ id: dq.id });

  const institutions = await scoreInstitutions(tx, asOf, from, period.timelyDays, weights);
  return { issues: issues.length, resolved: resolved.length, institutions };
}

/** The Institution DQ Score from completeness, timeliness, validity and verification shares. */
async function scoreInstitutions(
  tx: DbOrTx,
  asOf: string,
  from: string,
  timelyDays: number,
  weights: DqWeights,
) {
  const r = s.results;
  const inst = sql<string>`coalesce((select e.institution_id from assessment_events e where e.id = results.event_id), (select a.primary_institution_id from athletes a where a.id = results.athlete_id))`;
  const perResult = await tx
    .select({
      institutionId: inst,
      total: sql<number>`count(*)::int`,
      timely: sql<number>`count(*) filter (where (${r.createdAt} at time zone 'Asia/Kolkata')::date - ${r.measuredOn} <= ${timelyDays})::int`,
      invalid: sql<number>`count(*) filter (where ${r.status} = 'invalid' or ${r.verification} = 'rejected')::int`,
      exceptional: sql<number>`count(*) filter (where ${r.exceptional})::int`,
      verified: sql<number>`count(*) filter (where ${r.exceptional} and ${r.verification} = 'verified')::int`,
      athletes: sql<number>`count(distinct ${r.athleteId}) filter (where ${r.status} = 'valid')::int`,
    })
    .from(r)
    .where(and(eq(r.superseded, false), gte(r.measuredOn, from), lte(r.measuredOn, asOf)))
    .groupBy(inst);
  const a = s.athletes;
  const active = await tx
    .select({ institutionId: a.primaryInstitutionId, n: sql<number>`count(*)::int` })
    .from(a)
    .where(and(isNull(a.deletedAt), eq(a.status, 'active')))
    .groupBy(a.primaryInstitutionId);
  const resultsBy = new Map(perResult.map((x) => [x.institutionId, x]));
  let n = 0;
  for (const { institutionId, n: athletes } of active) {
    if (!institutionId || !athletes) continue;
    const x = resultsBy.get(institutionId);
    const { score, components } = dqScore(
      {
        completeness: x ? x.athletes / athletes : 0,
        timeliness: x && x.total ? x.timely / x.total : 0,
        validity: x && x.total ? (x.total - x.invalid) / x.total : 0,
        verification: x && x.exceptional ? x.verified / x.exceptional : x ? 1 : 0,
      },
      weights,
    );
    await tx
      .insert(s.dqScores)
      .values({
        institutionId,
        periodEnd: asOf,
        score,
        components: { ...components, results: x?.total ?? 0, athletes },
      })
      .onConflictDoUpdate({
        target: [s.dqScores.institutionId, s.dqScores.periodEnd],
        set: {
          score,
          components: { ...components, results: x?.total ?? 0, athletes },
          updatedAt: new Date(),
        },
      });
    n++;
  }
  return n;
}

function group<T>(xs: readonly T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    const g = m.get(k);
    if (g) g.push(x);
    else m.set(k, [x]);
  }
  return m;
}

const isoMinus = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
