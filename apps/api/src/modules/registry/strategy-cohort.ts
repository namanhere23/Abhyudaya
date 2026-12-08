import { and, eq, gte, isNull, lte, or, sql } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import { istToday, categoryKey, type StrategyObjective } from '@khel/core';
import { athleteScope } from '../../policy/scope';
import type { AuthUser } from '../../policy/types';
import type { PolicyService } from '../../policy/service';

export function activeSportEnrolment(sportId: string) {
  const a = s.athletes,
    e = s.enrolments,
    day = istToday();
  return sql`exists (select 1 from ${e} where ${and(eq(e.athleteId, a.id), eq(e.sportId, sportId), eq(e.status, 'active'), isNull(e.deletedAt), lte(e.startOn, day), or(isNull(e.endOn), gte(e.endOn, day)))})`;
}
export async function planningCoverage(
  db: DbOrTx,
  policy: PolicyService,
  u: AuthUser,
  o: StrategyObjective,
  sportId: string,
) {
  const a = s.athletes;
  const scopes = await Promise.all(
    ['strategy.plan', 'athletes.view', 'results.view', 'competitions.view'].map(async (cap) =>
      athleteScope(u, await policy.require(u, cap)),
    ),
  );
  const groups = await db
    .select({ born: a.dateOfBirth, sex: a.sex, n: sql<number>`count(*)::int` })
    .from(a)
    .where(
      and(
        ...scopes,
        activeSportEnrolment(sportId),
        eq(a.status, 'active'),
        isNull(a.deletedAt),
        isNull(a.paraClassification),
        sql`${a.consentPurposes} @> '["development_monitoring"]'::jsonb`,
      ),
    )
    .groupBy(a.dateOfBirth, a.sex);
  return new Map(
    o.categories.map((c) => [
      categoryKey(c),
      groups
        .filter((g) => g.sex === c.sex && g.born >= c.bornFrom && g.born <= c.bornThrough)
        .reduce((n, g) => n + g.n, 0),
    ]),
  );
}
