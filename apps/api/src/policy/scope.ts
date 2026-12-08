import { sql, type SQL, type AnyColumn } from 'drizzle-orm';
import type { ScopeLevel } from '@khel/core';
import { schema as s } from '@khel/db';
import { levelRank, RULE_MAX_LEVEL, type AuthUser, type GrantRule } from './types';

const FALSE = sql`false`;
const TRUE = sql`true`;
const TODAY_IN_INDIA = sql`(now() at time zone 'Asia/Kolkata')::date`;

/**
 * SQL condition: `institutionCol` is inside the position's scope node. Fails closed when the position is
 * broader than the rule allows (e.g. a state-level position holding a district-only rule).
 */
export function institutionInScope(user: AuthUser, rule: GrantRule, institutionCol: AnyColumn | SQL): SQL {
  const max = RULE_MAX_LEVEL[rule];
  if (!max) return FALSE;
  if (levelRank(user.scopeLevel) > levelRank(max)) return FALSE;
  return positionalCondition(user.scopeLevel, user.scopeId, institutionCol);
}

function positionalCondition(level: ScopeLevel, scopeId: string | null, col: AnyColumn | SQL): SQL {
  switch (level) {
    case 'state':
      return TRUE;
    case 'division':
      return sql`${col} in (select i.id from institutions i join districts d on d.id = i.district_id where d.division_id = ${scopeId})`;
    case 'district':
      return sql`${col} in (select i.id from institutions i where i.district_id = ${scopeId})`;
    case 'institution':
      return sql`${col} = ${scopeId}`;
    case 'squad':
      return sql`${col} in (select q.institution_id from squads q where q.id = ${scopeId})`;
    default:
      return FALSE;
  }
}

/** Athletes the coach currently coaches: active enrolments in squads with a current assignment. */
const coachAthletes = (userId: string): SQL => sql`(
  select e.athlete_id from enrolments e
  join squad_coaches sc on sc.squad_id = e.squad_id
  join coaches c on c.id = sc.coach_id
  where c.user_id = ${userId} and c.deleted_at is null
    and e.status = 'active' and e.deleted_at is null
    and e.start_on <= ${TODAY_IN_INDIA} and (e.end_on is null or e.end_on >= ${TODAY_IN_INDIA})
    and sc.deleted_at is null
    and sc.valid_from <= ${TODAY_IN_INDIA} and (sc.valid_to is null or sc.valid_to >= ${TODAY_IN_INDIA}))`;

/** Row filter for `athletes` for a capability rule (FR-REG/PRD §20.2 scope + relationship). */
export function athleteScope(user: AuthUser, rule: GrantRule): SQL {
  const a = s.athletes;
  if (rule === 'self') {
    if (user.role === 'guardian')
      return sql`${a.id} in (select g.athlete_id from guardians g where g.user_id = ${user.userId})`;
    return sql`${a.userId} = ${user.userId}`;
  }
  if (rule === 'own' || rule === 'own_only') return sql`${a.id} in ${coachAthletes(user.userId)}`;
  return institutionInScope(user, rule, a.primaryInstitutionId);
}

/** Row filter for `coaches`. `own_only` means a coach sees only their own record. */
export function coachScope(user: AuthUser, rule: GrantRule): SQL {
  const c = s.coaches;
  if (rule === 'own' || rule === 'own_only' || rule === 'self') return sql`${c.userId} = ${user.userId}`;
  return institutionInScope(user, rule, c.primaryInstitutionId);
}

/** Squads the user currently coaches (a live assignment). */
export const coachSquads = (userId: string): SQL => sql`(
  select sc.squad_id from squad_coaches sc
  join coaches c on c.id = sc.coach_id
  where c.user_id = ${userId} and c.deleted_at is null
    and sc.valid_from <= current_date and (sc.valid_to is null or sc.valid_to >= current_date))`;

/** Row filter for `assessment_events`: a coach's own squads' events, otherwise by the event's institution. */
export function eventScope(user: AuthUser, rule: GrantRule): SQL {
  const e = s.assessmentEvents;
  if (rule === 'own' || rule === 'own_only') return sql`${e.squadId} in ${coachSquads(user.userId)}`;
  if (rule === 'self') return FALSE;
  return institutionInScope(user, rule, e.institutionId);
}

/** Row filter for `squads`: own squads for coaches, own enrolments for athletes/guardians, else by institution. */
export function squadScope(user: AuthUser, rule: GrantRule): SQL {
  const q = s.squads;
  if (rule === 'own' || rule === 'own_only') return sql`${q.id} in ${coachSquads(user.userId)}`;
  if (rule === 'self')
    return sql`${q.id} in (select e.squad_id from enrolments e join athletes on athletes.id = e.athlete_id where e.status = 'active' and e.deleted_at is null and ${athleteScope(user, 'self')})`;
  return institutionInScope(user, rule, q.institutionId);
}

/** Row filter for `institutions`. */
export function institutionScope(user: AuthUser, rule: GrantRule): SQL {
  const i = s.institutions;
  if (rule === 'own' || rule === 'own_only') {
    return sql`${i.id} in (select q.institution_id from squads q join squad_coaches sc on sc.squad_id = q.id join coaches c on c.id = sc.coach_id where c.user_id = ${user.userId} and (sc.valid_to is null or sc.valid_to >= current_date))`;
  }
  if (rule === 'self')
    return sql`${i.id} in (select athletes.primary_institution_id from athletes where ${athleteScope(user, 'self')})`;
  return institutionInScope(user, rule, i.id);
}

/** Break-glass grants that are still running give out-of-scope access to one subject (PRD §20.4). */
export function breakGlass(user: AuthUser, subjectType: string, idCol: AnyColumn): SQL {
  return sql`exists (select 1 from break_glass_grants b where b.user_id = ${user.userId} and b.subject_type = ${subjectType} and b.subject_id = ${idCol} and b.expires_at > now())`;
}
