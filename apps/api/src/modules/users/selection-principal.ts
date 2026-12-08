import { and, eq, gt, isNull, or } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import type { AuthUser } from '../../policy/types';

/** Rehydrate a background request's current authority; never trust the role stored when it was queued. */
export async function currentSelectionPrincipal(ex: DbOrTx, saved: AuthUser): Promise<AuthUser | null> {
  const [p] = await ex
    .select({ role: s.positions.role, scopeLevel: s.positions.scopeLevel, scopeId: s.positions.scopeId })
    .from(s.positions)
    .innerJoin(s.users, eq(s.users.id, s.positions.holderUserId))
    .where(
      and(
        eq(s.positions.id, saved.positionId),
        eq(s.positions.holderUserId, saved.userId),
        eq(s.positions.isActive, true),
        eq(s.users.isActive, true),
        or(isNull(s.positions.expiresAt), gt(s.positions.expiresAt, new Date())),
      ),
    );
  return p ? { ...saved, ...p } : null;
}
