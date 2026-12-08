import { and, desc, eq, gte, lte } from 'drizzle-orm';
import {
  addDays,
  analyzeWearables,
  sleepPulsePattern,
  matchedSleepWeek,
  isoDate,
  type WearableMetric,
  type WearableReading,
  type WearableTimeline,
  wearableSettings,
} from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { z } from 'zod';
import { ConflictError, ForbiddenError, ValidationError } from '../../lib/errors';
export type Connection = typeof s.wearableConnections.$inferSelect;
const r = s.wearableReadings;
export async function ingest(tx: DbOrTx, connection: Connection, readings: WearableReading[], today: string) {
  if (readings.some((p) => !connection.metrics.includes(p.metric))) throw new ForbiddenError();
  if (readings.some((p) => p.date > today))
    throw new ValidationError('A reading cannot be dated in the future');
  let accepted = 0;
  for (const p of readings) {
    const inserted = await tx
      .insert(r)
      .values({ ...p, connectionId: connection.id })
      .onConflictDoNothing()
      .returning({ id: r.id });
    if (inserted.length) {
      accepted++;
      continue;
    }
    const [old] = await tx
      .select({ value: r.value })
      .from(r)
      .where(
        and(
          eq(r.connectionId, connection.id),
          eq(r.date, p.date),
          eq(r.metric, p.metric),
          eq(r.revision, p.revision),
        ),
      );
    if (!old || old.value !== p.value) throw new ConflictError('A correction needs a new revision');
  }
  return { accepted, duplicates: readings.length - accepted };
}
export function currentPoints(
  tx: DbOrTx,
  id: string,
  from: string,
  through: string,
  metric?: WearableMetric,
  knownAt?: Date,
) {
  return tx
    .selectDistinctOn([r.date, r.metric], {
      date: r.date,
      metric: r.metric,
      value: r.value,
      revision: r.revision,
      receivedAt: r.createdAt,
    })
    .from(r)
    .where(
      and(
        eq(r.connectionId, id),
        gte(r.date, from),
        lte(r.date, through),
        metric ? eq(r.metric, metric) : undefined,
        knownAt ? lte(r.createdAt, knownAt) : undefined,
      ),
    )
    .orderBy(r.date, r.metric, desc(r.revision));
}
export async function timeline(
  tx: DbOrTx,
  c: Connection,
  date: string,
  settings: z.infer<typeof wearableSettings>,
  knownAt?: Date,
): Promise<WearableTimeline> {
  const start = isoDate(addDays(new Date(date + 'T00:00:00Z'), -settings.days));
  const points = (await currentPoints(tx, c.id, start, date, undefined, knownAt)).filter((p) =>
    c.metrics.includes(p.metric),
  );
  return {
    connectionId: c.id,
    date,
    source: c.source,
    metrics: c.metrics,
    coach: c.coach,
    regional: c.regional,
    points: points
      .filter((p) => p.value !== null)
      .map((p) => ({ ...p, receivedAt: p.receivedAt.toISOString() })),
    sleepWeek: matchedSleepWeek(points, date, settings),
    sleepPulse: sleepPulsePattern(points, date, settings.minDays),
    evidence: analyzeWearables(points, date, settings).filter((p) => c.metrics.includes(p.metric)),
  };
}
