import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { addDays, isoDate, uuidv7, istToday, type WearableMetric } from '@khel/core';
import type { DbOrTx } from '../../client';
import * as s from '../../schema';
import { REFERENCE_DIR } from '../reference';
import { Rng } from './rng';

interface Profile {
  sleep: number;
  hr: number;
  steps: number;
  hrv: number;
  weekly: number[];
  coach: boolean;
}
interface Fixture {
  days: number;
  profiles: Profile[];
  sleepChangePerLoad: number;
  hrChangePerLoad: number;
  stepsPerLoad: number;
  hrvChangePerLoad: number;
}
const metrics: WearableMetric[] = ['restingHr', 'sleepMinutes', 'steps', 'rmssd'];

/** Explicit demo-only bootstrap. Existing sharing choices, corrections and other sources are preserved. */
export async function seedTrackerProfiles(db: DbOrTx, through = istToday()) {
  const fixture: Fixture = JSON.parse(
    readFileSync(join(REFERENCE_DIR, '../demo/tracker-profiles.json'), 'utf8'),
  );
  return db.transaction(async (tx) => {
    const athletes = await tx
      .select({ id: s.athletes.id, human: s.athletes.humanId })
      .from(s.athletes)
      .where(
        and(
          eq(s.athletes.isDemo, true),
          eq(s.athletes.status, 'active'),
          isNull(s.athletes.deletedAt),
          sql`${s.athletes.consentPurposes} @> '["development_monitoring"]'::jsonb`,
          sql`not exists(select 1 from audit_events e where e.object_type='wearable_connection' and e.object_id=${s.athletes.id}::text and e.action='DELETE /wearables/:id/grant')`,
        ),
      )
      .orderBy(s.athletes.humanId);
    const people = athletes.map(({ id, human }) => {
      const seed = [...human].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 17);
      const profile =
        fixture.profiles[(Number(human.split('-')[2]) - 1) % fixture.profiles.length] ?? fixture.profiles[0]!;
      return { id, seed, profile };
    });
    let inserted = 0;
    for (let i = 0; i < people.length; i += 24) {
      const group = people.slice(i, i + 24);
      await tx
        .insert(s.wearableConnections)
        .values(
          group.map((p) => ({
            athleteId: p.id,
            source: 'simulated' as const,
            notice: 'demo-profile-v1',
            metrics,
            coach: p.profile.coach,
            regional: false,
          })),
        )
        .onConflictDoNothing();
      const storedRanges = await tx
        .select({
          athleteId: s.wearableConnections.athleteId,
          start: sql<string>`min(${s.wearableReadings.date})`,
          end: sql<string>`max(${s.wearableReadings.date})`,
        })
        .from(s.wearableConnections)
        .innerJoin(s.wearableReadings, eq(s.wearableReadings.connectionId, s.wearableConnections.id))
        .where(
          and(
            inArray(
              s.wearableConnections.athleteId,
              group.map((p) => p.id),
            ),
            inArray(s.wearableConnections.notice, ['demo-profile-v1', 'demo']),
          ),
        )
        .groupBy(s.wearableConnections.athleteId);
      const rangeByAthlete = new Map(storedRanges.map((row) => [row.athleteId, row]));
      const observations = [];
      for (const person of group) {
        const identity = new Rng(person.seed);
        const pulseOffset = identity.int(-4, 4),
          sleepOffset = identity.int(-20, 20);
        const range = rangeByAthlete.get(person.id);
        for (let d = 0; d < fixture.days; d++) {
          const day = addDays(through, d - fixture.days + 1),
            date = isoDate(day);
          if (range && date >= range.start && date <= range.end) continue;
          const random = new Rng(person.seed ^ Math.floor(day.getTime() / 86_400_000));
          const load = person.profile.weekly[day.getUTCDay()]!;
          const sleep = Math.round(
            person.profile.sleep + sleepOffset + load * fixture.sleepChangePerLoad + random.normal(0, 24),
          );
          const hr = Math.round(
            person.profile.hr +
              pulseOffset +
              load * fixture.hrChangePerLoad +
              (person.profile.sleep + sleepOffset - sleep) / 26 +
              random.normal(0, 1.8),
          );
          const values = [
            hr,
            sleep,
            Math.max(
              0,
              Math.round(person.profile.steps + load * fixture.stepsPerLoad + random.normal(0, 1100)),
            ),
            Math.round(person.profile.hrv + load * fixture.hrvChangePerLoad + random.normal(0, 5)),
          ];
          const gap = random.next();
          for (const [j, metric] of metrics.entries()) {
            if (d > 0 && d < fixture.days - 1 && (gap < 0.025 || (gap < 0.08 && metric !== 'steps')))
              continue;
            observations.push({ id: uuidv7(), athlete: person.id, date, metric, value: values[j] });
          }
        }
      }
      if (!observations.length) continue;
      const result = (await tx.execute(sql`with added as (
        insert into wearable_readings (id,connection_id,local_date,metric,revision,value)
        select p.id,c.id,p.date,p.metric,1,p.value from
        jsonb_to_recordset(${JSON.stringify(observations)}::jsonb) as p(id uuid,athlete uuid,date date,metric text,value float8)
        join wearable_connections c on c.athlete_id=p.athlete and c.source='simulated'
        and c.notice in ('demo','demo-profile-v1') and c.metrics ? p.metric
        on conflict do nothing returning 1) select count(*)::int as total from added`)) as {
        rows: { total: number }[];
      };
      inserted += Number(result.rows[0]?.total);
    }
    return { athletes: people.length, readings: inserted };
  });
}
