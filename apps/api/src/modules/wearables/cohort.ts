import { and, eq, sql, type SQL } from 'drizzle-orm';
import { addDays, isoDate, istToday, type WearableCohort } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';

/** Publish the whole breakdown only if every occupied joint cell clears the threshold. */
export async function cohortCoverage(
  db: DbOrTx,
  scope: SQL | undefined,
  settings: { days: number; minDays: number; minCell: number },
): Promise<WearableCohort> {
  const a = s.athletes,
    c = s.wearableConnections,
    r = s.wearableReadings,
    today = istToday();
  const from = isoDate(addDays(new Date(today), -settings.days));
  const scoped = db
    .select({ id: c.id })
    .from(c)
    .innerJoin(a, eq(a.id, c.athleteId))
    .where(and(scope, eq(c.regional, true)));
  const result = await db.execute(sql`with eligible as (${scoped}),
 latest as (select distinct on (connection_id,metric,local_date) connection_id,metric,local_date,value
 from ${r} where connection_id in (select id from eligible) and local_date between ${from} and ${today}
 order by connection_id,metric,local_date,revision desc),
 metric_coverage as (select connection_id,metric, bool_or(local_date=${today}) as current,
 count(*) filter(where local_date<${today}) as previous from latest where value is not null group by connection_id,metric),
 status as (select e.id,coalesce(bool_or(m.current),false) as current,coalesce(bool_or(m.current and m.previous>=${settings.minDays}),false) as analyzable
 from eligible e left join metric_coverage m on e.id=m.connection_id group by e.id)
 select current,analyzable,count(*)::int as n from status group by current,analyzable`);
  const { rows: groups } = result as { rows: { current: boolean; analyzable: boolean; n: number }[] };
  const sum = (cells: typeof groups) => cells.reduce((total, row) => total + Number(row.n), 0);
  const total = sum(groups),
    publish = total >= settings.minCell && groups.every((g) => g.n >= settings.minCell);
  return {
    participants: total >= settings.minCell ? total : null,
    minCell: settings.minCell,
    current: publish ? sum(groups.filter((g) => g.current)) : null,
    analyzable: publish ? sum(groups.filter((g) => g.analyzable)) : null,
  };
}
