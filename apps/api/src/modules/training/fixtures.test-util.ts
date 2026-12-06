import { and, eq, sql } from 'drizzle-orm';
import { addDays, isoDate, istToday, uuidv7 } from '@khel/core';
import { schema as s } from '@khel/db';
import type { Harness } from '../../test/harness';

export interface TrainingWorld {
  coach: { token: string; userId: string };
  head: { token: string };
  /** A test position: the demo data has no medical staff persona. */
  medical: { token: string };
  squadId: string;
  institutionId: string;
  /** Actively enrolled athletes with development-monitoring consent. */
  athletes: string[];
}

/**
 * A coach with exactly one live squad, in an institution that also has a head and medical staff, so one
 * world covers recording, approval and medical-note rules.
 */
export async function trainingWorld(h: Harness, skipSquads: string[] = []): Promise<TrainingWorld> {
  const rows = (
    (await h.handle.db.execute(sql`
      select c.user_id as "userId", sc.squad_id as "squadId", q.institution_id as "institutionId",
             p.id as "positionId", hp.id as "headPositionId"
      from squad_coaches sc
      join coaches c on c.id = sc.coach_id
      join squads q on q.id = sc.squad_id and q.active and q.deleted_at is null
      join positions p on p.holder_user_id = c.user_id and p.role = 'coach' and p.is_active
      join positions hp on hp.role = 'institution_head' and hp.scope_id = q.institution_id and hp.is_active and hp.holder_user_id is not null
      where sc.valid_to is null and c.user_id is not null
        and (select count(*) from squad_coaches x join coaches y on y.id = x.coach_id
             where y.user_id = c.user_id and x.valid_to is null) = 1
        and (select count(*) from enrolments e join athletes a on a.id = e.athlete_id
             where e.squad_id = sc.squad_id and e.status = 'active' and e.deleted_at is null
               and a.consent_purposes @> '["development_monitoring"]'::jsonb) >= 3
      order by (select count(*) from enrolments e where e.squad_id = sc.squad_id and e.status = 'active') desc,
               q.name, c.user_id`)) as unknown as {
      rows: {
        userId: string;
        squadId: string;
        institutionId: string;
        positionId: string;
        headPositionId: string;
      }[];
    }
  ).rows.filter((r) => !skipSquads.includes(r.squadId));
  const pick = rows[0];
  if (!pick) throw new Error('No coach with a consented squad and an institution head in the demo data');
  // The demo has no medical staff persona; tests get one in the same institution.
  const [user] = await h.handle.db
    .insert(s.users)
    .values({ displayName: 'Test medical staff', isDemo: true })
    .returning();
  const [medical] = await h.handle.db
    .insert(s.positions)
    .values({
      title: 'Test medical staff',
      role: 'medical_staff',
      scopeLevel: 'institution',
      scopeId: pick.institutionId,
      holderUserId: user!.id,
      isDemo: true,
    })
    .returning();
  const enrolled = await h.handle.db
    .select({ id: s.enrolments.athleteId })
    .from(s.enrolments)
    .innerJoin(s.athletes, eq(s.athletes.id, s.enrolments.athleteId))
    .where(
      and(
        eq(s.enrolments.squadId, pick.squadId),
        eq(s.enrolments.status, 'active'),
        sql`${s.athletes.consentPurposes} @> '["development_monitoring"]'::jsonb`,
      ),
    );
  return {
    coach: { token: await h.tokenForPosition(pick.positionId), userId: pick.userId },
    head: { token: await h.tokenForPosition(pick.headPositionId) },
    medical: { token: await h.tokenForPosition(medical!.id) },
    squadId: pick.squadId,
    institutionId: pick.institutionId,
    athletes: enrolled.map((e) => e.id).sort(),
  };
}

export const daysAgo = (n: number) => isoDate(addDays(istToday(), -n));

export function sessionBody(
  squadId: string,
  over: Record<string, unknown> = {},
  marks: { athleteId: string; status: string; reason?: string | null; rpe?: number | null }[] = [],
) {
  return {
    squadId,
    sessionDate: istToday(),
    actualMinutes: 90,
    squadRpe: 6,
    typeTags: ['technical'],
    notes: null,
    source: 'manual',
    marks,
    ...over,
  };
}

export async function saveSession(h: Harness, token: string, body: Record<string, unknown>, id = uuidv7()) {
  const res = await h.inject('PUT', `/api/v1/training/sessions/${id}`, { token, body });
  return { id, res };
}
