import { and, eq, isNull, sql } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import type { FastifyInstance } from 'fastify';
import type { AuthUser } from '../../policy/types';
import { athleteScope, institutionInScope } from '../../policy/scope';
import { ForbiddenError } from '../../lib/errors';
export async function subjectFilter(services: FastifyInstance['services'], u: AuthUser, cap: string) {
  const rule = await services.policy.ruleFor(u.role, cap);
  const roles =
    cap === 'wearables.cohort'
      ? ['district_officer', 'division_officer', 'directorate']
      : cap === 'wearables.self'
        ? ['athlete']
        : ['athlete', 'coach'];
  if (!rule || !roles.includes(u.role)) throw new ForbiddenError();
  const a = s.athletes;
  const demo = services.env.DEMO_MODE;
  const enabled = demo || (await services.config.get<boolean>('feature.wearables'));
  return and(
    athleteScope(u, rule),
    u.role === 'athlete' ? eq(a.userId, u.userId) : undefined,
    u.role === 'coach' && rule !== 'own' && rule !== 'own_only' ? athleteScope(u, 'own') : undefined,
    isNull(a.deletedAt),
    eq(a.status, 'active'),
    eq(a.isDemo, demo),
    sql`${a.consentPurposes} @> '["development_monitoring"]'::jsonb`,
    u.role === 'coach' && u.scopeLevel === 'institution'
      ? institutionInScope(u, 'inst', a.primaryInstitutionId)
      : undefined,
    u.role === 'coach' && u.scopeLevel === 'squad'
      ? sql`exists(select 1 from enrolments e
          join squad_coaches sc on sc.squad_id=e.squad_id
          join coaches coach on coach.id=sc.coach_id
          where e.athlete_id=${a.id} and e.squad_id=${u.scopeId} and e.status='active' and e.deleted_at is null
          and coach.user_id=${u.userId} and coach.deleted_at is null
          and sc.valid_from<=current_date and (sc.valid_to is null or sc.valid_to>=current_date))`
      : undefined,
    demo
      ? undefined
      : sql`${a.dateOfBirth} <= (current_date - interval '18 years')::date and coalesce((select value='true'::jsonb from ${s.institutionFlags} where institution_id=${a.primaryInstitutionId} and key='wearables'), ${enabled})`,
  );
}
