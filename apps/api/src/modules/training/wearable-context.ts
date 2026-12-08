import { and, desc, eq, gte, isNull, lte, ne } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import { athleteSessionLoad } from '@khel/core';
export async function wearableTraining(db: DbOrTx, id: string, from: string, through: string) {
  const a = s.attendance,
    t = s.trainingSessions;
  const rows = await db
    .select({ date: t.sessionDate, minutes: t.actualMinutes, rpe: a.rpe, squad: t.squadRpe })
    .from(a)
    .innerJoin(t, eq(t.id, a.sessionId))
    .where(
      and(
        eq(a.athleteId, id),
        eq(a.status, 'present'),
        isNull(a.deletedAt),
        isNull(t.deletedAt),
        ne(t.approvalStatus, 'rejected'),
        gte(t.sessionDate, from),
        lte(t.sessionDate, through),
      ),
    )
    .orderBy(desc(t.sessionDate), t.id)
    .limit(250);
  return rows.map((r) => ({
    date: r.date,
    minutes: r.minutes,
    load: athleteSessionLoad(
      { status: 'present', rpe: r.rpe },
      { squadRpe: r.squad, actualMinutes: r.minutes },
    ),
    individual: r.rpe !== null,
  }));
}
