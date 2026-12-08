import { and, inArray, isNull } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';

/** Minimal current eligibility/consent projection for an authorized selection pool. No contact fields. */
export async function selectionSubjects(ex: DbOrTx, athleteIds: string[]) {
  if (!athleteIds.length) return [];
  return ex
    .select({
      id: s.athletes.id,
      sex: s.athletes.sex,
      purposes: s.athletes.consentPurposes,
      status: s.athletes.status,
    })
    .from(s.athletes)
    .where(and(inArray(s.athletes.id, athleteIds), isNull(s.athletes.deletedAt)));
}
