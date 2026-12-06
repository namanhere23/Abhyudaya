import { and, eq, isNull } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import { RuleViolationError, ValidationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

/** Today's date (YYYY-MM-DD) in India Standard Time. */
export const todayIst = (now = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);

/** A reason code must exist and be active in the admin-managed list (FR-ADM-02). */
export async function assertReasonCode(
  ex: DbOrTx,
  category: string,
  code: string | null | undefined,
  path: string,
) {
  if (!code) throw new ValidationError('Choose a reason', [{ path, message: 'Choose a reason' }]);
  const [row] = await ex
    .select({ id: s.reasonCodes.id })
    .from(s.reasonCodes)
    .where(
      and(eq(s.reasonCodes.category, category), eq(s.reasonCodes.code, code), eq(s.reasonCodes.active, true)),
    );
  if (!row) throw new ValidationError('Unknown reason', [{ path, message: 'Choose a reason from the list' }]);
}

/**
 * Where an athlete may be enrolled by this user: the institution must be in their `athletes.manage` scope and
 * offer the sport; a squad must belong to that institution and sport, and be one the user may manage.
 */
export async function assertPlacement(
  policy: PolicyService,
  user: AuthUser,
  p: { institutionId: string; sportId: string; squadId?: string | null },
  ex: DbOrTx,
  paths = { institutionId: 'institutionId', sportId: 'sportId', squadId: 'squadId' },
) {
  const instFilter = await policy.institutionFilter(user, 'athletes.manage', ex);
  const [inst] = await ex
    .select({ id: s.institutions.id })
    .from(s.institutions)
    .where(and(eq(s.institutions.id, p.institutionId), isNull(s.institutions.deletedAt), instFilter));
  if (!inst)
    throw new ValidationError('That institution is outside your area', [
      { path: paths.institutionId, message: 'Choose an institution you manage' },
    ]);
  const [offered] = await ex
    .select({ id: s.institutionSports.id })
    .from(s.institutionSports)
    .where(
      and(eq(s.institutionSports.institutionId, p.institutionId), eq(s.institutionSports.sportId, p.sportId)),
    );
  if (!offered)
    throw new RuleViolationError('sport_not_offered', 'The institution does not offer this sport', [
      { path: paths.sportId, message: 'Choose a sport the institution offers' },
    ]);
  const rule = await policy.ruleFor(user.role, 'athletes.manage', ex);
  if (!p.squadId) {
    // A coach registers athletes into one of their own squads.
    if (rule === 'own' || rule === 'own_only')
      throw new ValidationError('Choose one of your squads', [
        { path: paths.squadId, message: 'Choose one of your squads' },
      ]);
    return;
  }
  const squadFilter = await policy.squadFilter(user, 'athletes.manage', ex);
  const [squad] = await ex
    .select({ institutionId: s.squads.institutionId, sportId: s.squads.sportId })
    .from(s.squads)
    .where(and(eq(s.squads.id, p.squadId), isNull(s.squads.deletedAt), squadFilter));
  if (!squad || squad.institutionId !== p.institutionId || squad.sportId !== p.sportId)
    throw new ValidationError('That squad does not match the institution and sport', [
      { path: paths.squadId, message: 'Choose a squad of this institution and sport' },
    ]);
}
