import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import type { AuthUser } from '../../policy/types';
import type { PolicyService } from '../../policy/service';
import { coachScope, institutionScope } from '../../policy/scope';

export async function campResources(db: DbOrTx, policy: PolicyService, u: AuthUser, sportId: string) {
  const rule = await policy.require(u, 'strategy.plan'),
    c = s.coaches,
    i = s.institutions,
    f = s.facilities;
  const coachRule = await policy.require(u, 'coaches.view');
  const coaches = await db
    .select({ id: c.id, name: c.nameEn, institutionId: c.primaryInstitutionId })
    .from(c)
    .innerJoin(s.coachSports, and(eq(s.coachSports.coachId, c.id), eq(s.coachSports.sportId, sportId)))
    .where(and(eq(c.active, true), isNull(c.deletedAt), coachScope(u, rule), coachScope(u, coachRule)))
    .orderBy(c.nameEn, c.id)
    .limit(1000);
  const venues = await db
    .select({ id: f.id, name: i.name, type: f.facilityTypeCode, institutionId: i.id })
    .from(f)
    .innerJoin(i, eq(i.id, f.institutionId))
    .where(
      and(
        institutionScope(u, rule),
        isNull(i.deletedAt),
        eq(i.active, true),
        gt(f.count, 0),
        ne(f.condition, 'unavailable'),
      ),
    )
    .orderBy(i.name, f.facilityTypeCode, f.id)
    .limit(1000);
  return { coaches, venues };
}
