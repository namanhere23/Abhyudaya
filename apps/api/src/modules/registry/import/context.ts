import { and, eq, isNull, sql } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import type { PolicyService } from '../../../policy/service';
import type { AuthUser } from '../../../policy/types';

/**
 * Everything a file's rows refer to, loaded once per import (IDs → rows, codes → ids) and limited to the
 * user's scope, so a row naming a place the user does not manage reads as "unknown" rather than leaking it.
 */
export interface ImportContext {
  institutions: Map<string, { id: string; districtId: string; sports: Set<string> }>;
  sports: Map<string, string>;
  /** `${institutionId}|${sportId}|${name lowercased}` → squad id (squads the user may place athletes in). */
  squads: Map<string, string>;
  districtsByLgd: Map<string, string>;
  /** Only for kinds that reference existing people. */
  athletes: Map<string, string>;
  coaches: Map<string, string>;
  /** Coaches (own rule) must place every athlete in one of their squads. */
  squadRequired: boolean;
}

export const squadKey = (institutionId: string, sportId: string, name: string) =>
  `${institutionId}|${sportId}|${name.trim().toLowerCase()}`;

export async function loadContext(
  policy: PolicyService,
  user: AuthUser,
  capability: 'athletes.manage' | 'coaches.manage' | 'results.enter',
  needs: { athletes?: boolean; coaches?: boolean },
  ex: DbOrTx,
): Promise<ImportContext> {
  const instFilter = await policy.institutionFilter(user, capability, ex);
  const [insts, offered, sports, districts] = await Promise.all([
    ex
      .select({
        id: s.institutions.id,
        humanId: s.institutions.humanId,
        districtId: s.institutions.districtId,
      })
      .from(s.institutions)
      .where(and(isNull(s.institutions.deletedAt), instFilter)),
    ex
      .select({ institutionId: s.institutionSports.institutionId, sportId: s.institutionSports.sportId })
      .from(s.institutionSports),
    ex.select({ id: s.sports.id, code: s.sports.code }).from(s.sports).where(eq(s.sports.active, true)),
    ex.select({ id: s.districts.id, lgd: s.districts.lgdCode }).from(s.districts),
  ]);
  const institutions = new Map<string, { id: string; districtId: string; sports: Set<string> }>();
  const byId = new Map<string, Set<string>>();
  for (const i of insts) {
    const set = new Set<string>();
    byId.set(i.id, set);
    institutions.set(i.humanId.toUpperCase(), { id: i.id, districtId: i.districtId, sports: set });
  }
  for (const o of offered) byId.get(o.institutionId)?.add(o.sportId);

  const squadFilter = await policy.squadFilter(user, 'athletes.manage', ex);
  const squadRows = await ex
    .select({
      id: s.squads.id,
      institutionId: s.squads.institutionId,
      sportId: s.squads.sportId,
      name: s.squads.name,
    })
    .from(s.squads)
    .where(and(isNull(s.squads.deletedAt), squadFilter));

  const athletes = new Map<string, string>();
  if (needs.athletes) {
    const filter = await policy.athleteFilter(user, 'athletes.manage', ex);
    const rows = await ex
      .select({ id: s.athletes.id, humanId: s.athletes.humanId })
      .from(s.athletes)
      .where(and(filter, sql`${s.athletes.status} <> 'merged'`));
    for (const r of rows) athletes.set(r.humanId.toUpperCase(), r.id);
  }
  const coaches = new Map<string, string>();
  if (needs.coaches) {
    const filter = await policy.coachFilter(user, 'coaches.manage', ex);
    const rows = await ex
      .select({ id: s.coaches.id, humanId: s.coaches.humanId })
      .from(s.coaches)
      .where(and(filter, eq(s.coaches.active, true)));
    for (const r of rows) coaches.set(r.humanId.toUpperCase(), r.id);
  }
  const rule = await policy.ruleFor(user.role, 'athletes.manage', ex);
  return {
    institutions,
    sports: new Map(sports.map((x) => [x.code.toUpperCase(), x.id])),
    squads: new Map(squadRows.map((q) => [squadKey(q.institutionId, q.sportId, q.name), q.id])),
    districtsByLgd: new Map(districts.filter((d) => d.lgd).map((d) => [d.lgd!, d.id])),
    athletes,
    coaches,
    squadRequired: rule === 'own' || rule === 'own_only',
  };
}
