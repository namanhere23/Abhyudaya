import { inArray } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';

/** Internal projection for already-authorized selection measurements; never exposed as a route. */
export async function selectionPercentiles(ex: DbOrTx, resultIds: string[]) {
  if (!resultIds.length) return [];
  return ex
    .select({
      resultId: s.derivedScores.resultId,
      percentile: s.derivedScores.percentile,
      normVersion: s.derivedScores.normVersion,
      updatedAt: s.derivedScores.updatedAt,
    })
    .from(s.derivedScores)
    .where(inArray(s.derivedScores.resultId, resultIds));
}
