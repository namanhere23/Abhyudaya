import { and, asc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm';
import { istToday } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import { athleteScope, coachScope } from '../../policy/scope';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

export async function roadmapRoster(
  db: DbOrTx,
  policy: PolicyService,
  user: AuthUser,
  sportId: string,
  personal: boolean,
) {
  const a = s.athletes,
    e = s.enrolments,
    q = s.squads,
    sc = s.squadCoaches,
    c = s.coaches,
    today = istToday();
  const caps = personal
    ? ['strategy.chat', 'athletes.view', 'portal.view']
    : ['strategy.chat', 'athletes.view', 'results.view', 'strategy.plan', 'competitions.view'];
  const scopes = await Promise.all(
    caps.map(async (cap) => athleteScope(user, await policy.require(user, cap))),
  );
  const coachRule = await policy.ruleFor(user.role, 'coaches.view');
  const coaches = !personal && coachRule ? coachScope(user, coachRule) : personal ? sql`true` : sql`false`;
  const rows = await db
    .select({
      id: a.id,
      name: a.nameEn,
      nameHi: a.nameHi,
      born: a.dateOfBirth,
      sex: a.sex,
      classification: a.paraClassification,
      coach: c.nameEn,
      coachHi: c.nameHi,
    })
    .from(a)
    .innerJoin(
      e,
      and(
        eq(e.athleteId, a.id),
        eq(e.sportId, sportId),
        eq(e.status, 'active'),
        isNull(e.deletedAt),
        lte(e.startOn, today),
        or(isNull(e.endOn), gte(e.endOn, today)),
      ),
    )
    .leftJoin(q, and(eq(q.id, e.squadId), eq(q.sportId, sportId), isNull(q.deletedAt)))
    .leftJoin(
      sc,
      and(
        eq(sc.squadId, q.id),
        lte(sc.validFrom, today),
        or(isNull(sc.validTo), gte(sc.validTo, today)),
        isNull(sc.deletedAt),
      ),
    )
    .leftJoin(c, and(eq(c.id, sc.coachId), eq(c.active, true), isNull(c.deletedAt), coaches))
    .where(
      and(
        ...scopes,
        user.role === 'coach' ? eq(c.userId, user.userId) : undefined,
        eq(a.status, 'active'),
        isNull(a.deletedAt),
        sql`${a.consentPurposes} @> '["development_monitoring"]'::jsonb`,
      ),
    )
    .orderBy(
      asc(a.id),
      sql`case when ${c.id} is not null then 0 else 1 end`,
      sql`case when ${sc.role} = 'head' then 0 else 1 end`,
      asc(c.id),
    );
  return [
    ...new Map(
      rows
        .slice()
        .reverse()
        .map((r) => [r.id, r]),
    ).values(),
  ];
}
