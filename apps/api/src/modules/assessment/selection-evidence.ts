import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';

/** Internal projection. Caller must authorize the selection and pass only its current pool IDs. */
export async function selectionMeasurements(ex: DbOrTx, athleteIds: string[]) {
  if (!athleteIds.length) return [];
  return ex
    .select({
      id: s.results.id,
      athleteId: s.results.athleteId,
      testCode: s.results.testCode,
      testVersionId: s.results.testVersionId,
      measuredOn: s.results.measuredOn,
      verified: s.results.verification,
      updatedAt: s.results.updatedAt,
      label: s.testVersions.nameEn,
      labelHi: s.testVersions.nameHi,
    })
    .from(s.results)
    .innerJoin(s.testVersions, eq(s.testVersions.id, s.results.testVersionId))
    .where(
      and(
        inArray(s.results.athleteId, athleteIds),
        eq(s.results.status, 'valid'),
        eq(s.results.superseded, false),
        isNull(s.results.deletedAt),
      ),
    )
    .orderBy(desc(s.results.measuredOn), desc(s.results.createdAt), desc(s.results.id));
}
