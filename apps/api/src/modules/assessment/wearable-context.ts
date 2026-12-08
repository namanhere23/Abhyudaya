import { and, desc, eq, gte, isNull, lte } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
export function wearableAssessments(db: DbOrTx, id: string, from: string, through: string) {
  const r = s.results;
  return db
    .select({
      date: r.measuredOn,
      code: r.testCode,
      version: r.testVersionId,
      unit: r.unit,
      value: r.value,
      method: r.method,
    })
    .from(r)
    .where(
      and(
        eq(r.athleteId, id),
        gte(r.measuredOn, from),
        lte(r.measuredOn, through),
        eq(r.status, 'valid'),
        eq(r.verification, 'verified'),
        eq(r.superseded, false),
        isNull(r.deletedAt),
      ),
    )
    .orderBy(desc(r.measuredOn), r.id)
    .limit(250);
}
