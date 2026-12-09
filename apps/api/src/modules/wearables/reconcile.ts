import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import type { DailyPoint, WearableReading } from '@khel/core';
import { ingest, type Connection } from './storage';
/** Only for a fully paginated, authoritative source window, under the connection lock. */
export async function reconcileDays(
  tx: DbOrTx,
  c: Connection,
  points: DailyPoint[],
  from: string,
  through: string,
) {
  const r = s.wearableReadings;
  const old = await tx
    .selectDistinctOn([r.date, r.metric])
    .from(r)
    .where(and(eq(r.connectionId, c.id), gte(r.date, from), lte(r.date, through)))
    .orderBy(r.date, r.metric, desc(r.revision));
  const changes: WearableReading[] = [];
  const incoming = new Map(points.map((p) => [p.date + p.metric, p]));
  for (const row of old) {
    const key = row.date + row.metric,
      next = incoming.get(key)?.value ?? null;
    incoming.delete(key);
    if (next !== row.value)
      changes.push({ date: row.date, metric: row.metric, value: next, revision: row.revision + 1 });
  }
  for (const p of incoming.values()) changes.push({ ...p, revision: 1 });
  return ingest(tx, c, changes, through);
}
