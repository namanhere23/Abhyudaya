import { sql } from 'drizzle-orm';
import type { Db, DbOrTx } from '../client';

/**
 * Removes every demo row (FR-ADM-08) while leaving reference data and real records untouched.
 * Root entities carry `is_demo`; child rows go with them through ON DELETE CASCADE. Tables that refer
 * to people by plain id (alerts, cases, awards …) are then cleared of orphans.
 *
 * The audit log is never touched: it is append-only and hash-chained (PRD §20.5), so deleting any entry —
 * demo or not — would break verification of every later entry. Demo audit entries stay, flagged is_demo.
 */
export async function resetDemo(db: Db): Promise<Record<string, number>> {
  const removed: Record<string, number> = {};
  await db.transaction(async (tx) => {
    const run = async (label: string, statement: string) => {
      const res = await tx.execute(sql.raw(statement));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      removed[label] = Number((res as any).affectedRows ?? (res as any).rowCount ?? 0);
    };
    await run('report_jobs', 'delete from report_jobs where is_demo');
    await run('report_schedules', 'delete from report_schedules where is_demo');
    await run('grievances', 'delete from grievances where is_demo');
    await run('dpr_requests', 'delete from dpr_requests where is_demo');
    await run('selection_events', 'delete from selection_events where is_demo');
    await run('trials', 'delete from trials where is_demo');
    await tx.execute(sql`update config_settings set value = value - array(select id::text from competitions where is_demo) where key = 'strategy.meet_programs'`);
    await run('competitions', 'delete from competitions where is_demo');
    await run('athletes', 'delete from athletes where is_demo');
    await run('coaches', 'delete from coaches where is_demo');
    await run('assessment_events', 'delete from assessment_events where is_demo');
    await run('squads', 'delete from squads where is_demo');
    await run('institutions', 'delete from institutions where is_demo');
    await run('positions', 'delete from positions where is_demo');
    await run('users', 'delete from users where is_demo');
    await run('files', 'delete from files where is_demo');

    const athleteOrCoach = `(select id from athletes union all select id from coaches)`;
    await run(
      'alerts',
      `delete from alerts where subject_id not in (select id from athletes union all select id from coaches union all select id from institutions)`,
    );
    await run(
      'cases',
      `delete from cases where subject_id not in (select id from athletes union all select id from coaches union all select id from institutions)`,
    );
    await run('export_requests', 'delete from export_requests where user_id not in (select id from users)');
    await run('saved_views', 'delete from saved_views where user_id not in (select id from users)');
    await run('awards', `delete from awards where subject_id not in ${athleteOrCoach}`);
    await run('xp_ledger', `delete from xp_ledger where subject_id not in ${athleteOrCoach}`);
    await run('streaks', `delete from streaks where subject_id not in ${athleteOrCoach}`);
    await run(
      'narratives',
      `delete from narratives where subject_id not in (select id from athletes union all select id from coaches union all select id from institutions union all select id from districts)`,
    );
    await run(
      'derived_scores',
      `delete from derived_scores where athlete_id not in (select id from athletes)`,
    );
    await run(
      'dq_issues',
      `delete from dq_issues where institution_id is null and subject_id is not null and subject_id not in ${athleteOrCoach}`,
    );
    await run(
      'institution_flags',
      `delete from institution_flags where institution_id not in (select id from institutions)`,
    );
    await run(
      'records',
      `delete from records where holder_athlete_id is not null and holder_athlete_id not in (select id from athletes)`,
    );
    await run('sync_receipts', `delete from sync_receipts where user_id not in (select id from users)`);
  });
  return removed;
}

/** True when demo rows are present (seedDemo refuses to run twice; reset first). */
export async function hasDemoData(db: DbOrTx): Promise<boolean> {
  const res = await db.execute(
    sql.raw(
      'select (exists (select 1 from users where is_demo) or exists (select 1 from institutions where is_demo) or exists (select 1 from athletes where is_demo)) as present',
    ),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return Boolean((res as any).rows[0]?.present);
}
