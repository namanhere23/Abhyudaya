import { sql } from 'drizzle-orm';
import type { DbOrTx } from '@khel/db';

export interface Subject {
  athleteId: string | null;
  institutionId: string | null;
  districtId: string | null;
}

export interface Owner {
  userId: string;
  positionId: string | null;
  role: string;
}

const rowsOf = <T>(res: unknown): T[] => (res as { rows: T[] }).rows;

/** The holder of a role for this subject, or null when nobody holds it (FR-ALR-03 routing). */
async function holder(ex: DbOrTx, role: string, sub: Subject): Promise<Owner | null> {
  if (role === 'coach') {
    if (!sub.athleteId) return null;
    const [row] = rowsOf<{ user_id: string; position_id: string | null }>(
      await ex.execute(sql`
        select c.user_id, (select p.id from positions p where p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active limit 1) as position_id
        from enrolments e
        join squad_coaches sc on sc.squad_id = e.squad_id
        join coaches c on c.id = sc.coach_id
        where e.athlete_id = ${sub.athleteId} and e.status = 'active' and e.deleted_at is null
          and c.user_id is not null and c.deleted_at is null
          and sc.valid_from <= current_date and (sc.valid_to is null or sc.valid_to >= current_date)
        order by e.is_primary desc, (sc.role = 'head') desc, sc.valid_from
        limit 1`),
    );
    return row ? { userId: row.user_id, positionId: row.position_id, role } : null;
  }
  const node =
    role === 'directorate'
      ? sql`p.scope_level = 'state'`
      : role === 'division_officer'
        ? sql`p.scope_level = 'division' and p.scope_id = (select d.division_id from districts d where d.id = ${sub.districtId})`
        : role === 'district_officer'
          ? sql`p.scope_level = 'district' and p.scope_id = ${sub.districtId}`
          : sql`p.scope_level = 'institution' and p.scope_id = ${sub.institutionId}`;
  const [row] = rowsOf<{ id: string; holder_user_id: string }>(
    await ex.execute(sql`
      select p.id, p.holder_user_id from positions p
      where p.role = ${role} and p.holder_user_id is not null and p.is_active and ${node}
      order by p.title limit 1`),
  );
  return row ? { userId: row.holder_user_id, positionId: row.id, role } : null;
}

/**
 * Who owns a new or escalated case: the holder of `role` for the subject. When nobody holds that role
 * (a squad without a coach, a vacant post) the case goes up the ladder, so a case never sits unowned.
 */
export async function resolveOwner(
  ex: DbOrTx,
  role: string,
  sub: Subject,
  ladder: readonly string[],
): Promise<Owner | null> {
  const start = Math.max(0, ladder.indexOf(role));
  const roles = ladder.includes(role) ? ladder.slice(start) : [role, ...ladder];
  for (const r of roles) {
    const found = await holder(ex, r, sub);
    if (found) return found;
  }
  return null;
}
