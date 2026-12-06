import { sql } from 'drizzle-orm';
import { formatHumanId, type HumanIdKind } from '@khel/core';
import type { DbOrTx } from '@khel/db';

/** Never-reset database sequences behind each permanent ID (FR-REG-02). */
const SEQUENCES: Record<HumanIdKind, string> = {
  athlete: 'athlete_human_id_seq',
  coach: 'coach_human_id_seq',
  institution: 'institution_human_id_seq',
};

/** Registration year in India Standard Time (an athlete registered at 01:00 IST on 1 Jan belongs to the new year). */
export const istYear = (now: Date): number =>
  Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric' }).format(now));

/**
 * Issues the next permanent ID. A sequence value is never handed out twice, even when the transaction
 * that drew it rolls back, so IDs of failed, merged or deleted records are never reused.
 */
export async function issueHumanId(ex: DbOrTx, kind: HumanIdKind, now = new Date()): Promise<string> {
  const res = (await ex.execute(sql.raw(`select nextval('${SEQUENCES[kind]}')::int as v`))) as unknown as {
    rows: { v: number }[];
  };
  return formatHumanId(kind, res.rows[0]!.v, istYear(now));
}
