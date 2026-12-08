import { and, eq, inArray, desc, isNull, isNotNull, lte, sql } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import type { SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

/** Latest verified related assessment. Test protocols and competition finals remain distinct. */
export async function preparationAssessments(
  db: DbOrTx,
  scopes: SQL[],
  athletes: string[],
  tests: string[],
  cutoff: string,
) {
  const r = s.results,
    a = s.athletes;
  if (!athletes.length || !tests.length) return [];
  return db
    .selectDistinctOn([r.athleteId, r.testCode], {
      athleteId: r.athleteId,
      code: r.testCode,
      resultId: r.id,
      value: r.value,
      unit: r.unit,
      on: r.measuredOn,
      method: r.method,
    })
    .from(r)
    .innerJoin(a, eq(a.id, r.athleteId))
    .where(
      and(
        ...scopes,
        eq(a.status, 'active'),
        isNull(a.deletedAt),
        sql`${a.consentPurposes} @> '["development_monitoring"]'::jsonb`,
        inArray(a.id, athletes),
        inArray(r.testCode, tests),
        eq(r.status, 'valid'),
        eq(r.verification, 'verified'),
        eq(r.superseded, false),
        isNull(r.deletedAt),
        isNotNull(r.value),
        lte(r.measuredOn, cutoff),
      ),
    )
    .orderBy(r.athleteId, r.testCode, desc(r.measuredOn), desc(r.id));
}

/** A retest must use the same athlete, test version, method and unit as the approved baseline. */
export async function comparableRetest(
  db: DbOrTx,
  baselineId: string,
  openedOn: string,
  through: string,
  scopes: SQL[],
  completedId: string | null,
) {
  const old = alias(s.results, 'baseline_assessment'),
    next = s.results,
    a = s.athletes,
    version = s.testVersions;
  const valid = (r: typeof s.results | typeof old) =>
    and(
      eq(r.status, 'valid'),
      eq(r.verification, 'verified'),
      eq(r.superseded, false),
      isNull(r.deletedAt),
      isNotNull(r.value),
    );
  const [row] = await db
    .select({
      code: old.testCode,
      baseline: old.value,
      on: old.measuredOn,
      unit: old.unit,
      followup: next.value,
      date: next.measuredOn,
      id: next.id,
      direction: version.direction,
    })
    .from(old)
    .innerJoin(a, eq(a.id, old.athleteId))
    .innerJoin(version, eq(version.id, old.testVersionId))
    .innerJoin(
      next,
      and(
        eq(next.athleteId, a.id),
        eq(next.testVersionId, old.testVersionId),
        eq(next.unit, old.unit),
        eq(next.method, old.method),
        sql`${next.measuredOn} > ${old.measuredOn}`,
      ),
    )
    .where(
      and(
        ...scopes,
        eq(old.id, baselineId),
        valid(old),
        valid(next),
        isNull(a.deletedAt),
        eq(a.status, 'active'),
        sql`${a.consentPurposes} @> '["development_monitoring"]'::jsonb`,
        sql`${next.measuredOn} >= ${openedOn}`,
        lte(next.measuredOn, through),
      ),
    )
    .orderBy(desc(sql`${next.id} = ${completedId}`), desc(next.measuredOn), desc(next.id))
    .limit(1);
  if (!row || row.baseline === null || row.followup === null) return null;
  return {
    code: row.code,
    baseline: row.baseline,
    unit: row.unit,
    observedOn: row.on,
    completed: row.id === completedId,
    followup: {
      resultId: row.id,
      value: row.followup,
      date: row.date,
      improvement: Number(((row.followup - row.baseline) * (row.direction === 'higher' ? 1 : -1)).toFixed(6)),
    },
  };
}
