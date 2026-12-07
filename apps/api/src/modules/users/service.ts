import { and, asc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import type { Role, ScopeLevel } from '@khel/core';
import { hashPassword, schema as s, type Db } from '@khel/db';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import { levelRank, ROLE_SCOPE_LEVELS, type AuthUser } from '../../policy/types';

export interface CreateOfficialInput {
  displayName: string;
  displayNameHi?: string;
  phone?: string;
  email?: string;
  password?: string;
  requiresOtp: boolean;
  preferredLang: 'en' | 'hi';
  role: Role;
  scopeLevel: ScopeLevel;
  scopeId: string | null;
  title: string;
  titleHi?: string;
}

/** Roles only a state-level administrator may create (they see everything). */
const STATE_ONLY_ROLES = new Set<Role>(['directorate', 'mis_admin', 'auditor', 'sports_scientist']);

/** Position-based user administration (PRD FR-ADM-01). Athlete/guardian accounts come from the registry. */
export class UsersService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
  ) {}

  /** Positions whose scope node lies inside the caller's scope. */
  async listPositions(user: AuthUser, q?: string, limit = 100) {
    const scope = positionScopeSql(user);
    const where: SQL[] = [scope, sql`${s.positions.role} not in ('athlete', 'guardian')`];
    if (q) where.push(or(ilike(s.positions.title, `%${q}%`), ilike(s.users.displayName, `%${q}%`))!);
    return this.db
      .select({
        id: s.positions.id,
        title: s.positions.title,
        titleHi: s.positions.titleHi,
        role: s.positions.role,
        scopeLevel: s.positions.scopeLevel,
        scopeId: s.positions.scopeId,
        isActive: s.positions.isActive,
        holderUserId: s.positions.holderUserId,
        holderName: s.users.displayName,
        holderPhone: s.users.phone,
      })
      .from(s.positions)
      .leftJoin(s.users, eq(s.users.id, s.positions.holderUserId))
      .where(and(...where))
      .orderBy(asc(s.positions.role), asc(s.positions.title))
      .limit(limit);
  }

  private async assertCanManage(caller: AuthUser, role: Role, level: ScopeLevel, scopeId: string | null) {
    if (role === 'athlete' || role === 'guardian')
      throw new ValidationError('Athlete and guardian accounts are created from the athlete registry');
    if (!ROLE_SCOPE_LEVELS[role].includes(level))
      throw new ValidationError(
        `A ${role} position must be at ${ROLE_SCOPE_LEVELS[role].join(' or ')} level`,
      );
    if (level !== 'state' && !scopeId)
      throw new ValidationError('Choose the division, district or institution for this position');
    if (STATE_ONLY_ROLES.has(role) && caller.scopeLevel !== 'state')
      throw new ForbiddenError('Only state administrators can create this role');
    if (caller.scopeLevel !== 'state' && levelRank(level) >= levelRank(caller.scopeLevel)) {
      throw new ForbiddenError('You can only create positions below your own level');
    }
    if (!(await this.policy.containsNode(caller, level, scopeId))) throw new NotFoundError('Scope');
  }

  async createOfficial(caller: AuthUser, input: CreateOfficialInput) {
    await this.assertCanManage(caller, input.role, input.scopeLevel, input.scopeId);
    if (!input.phone && !input.email) throw new ValidationError('Give a mobile number or an email');
    if (input.requiresOtp && !input.phone)
      throw new ValidationError('Two-step sign-in needs a mobile number');
    return this.db.transaction(async (tx) => {
      const clash = await tx
        .select({ id: s.users.id })
        .from(s.users)
        .where(
          or(
            input.phone ? eq(s.users.phone, input.phone) : sql`false`,
            input.email ? eq(s.users.email, input.email.toLowerCase()) : sql`false`,
          ),
        );
      if (clash.length) throw new ConflictError('A user with this mobile number or email already exists');
      const [user] = await tx
        .insert(s.users)
        .values({
          displayName: input.displayName,
          displayNameHi: input.displayNameHi ?? null,
          phone: input.phone ?? null,
          email: input.email?.toLowerCase() ?? null,
          passwordHash: input.password ? hashPassword(input.password) : null,
          requiresOtp: input.requiresOtp,
          preferredLang: input.preferredLang,
        })
        .returning();
      const [position] = await tx
        .insert(s.positions)
        .values({
          title: input.title,
          titleHi: input.titleHi ?? null,
          role: input.role,
          scopeLevel: input.scopeLevel,
          scopeId: input.scopeId,
          holderUserId: user!.id,
        })
        .returning();
      return { userId: user!.id, positionId: position!.id };
    });
  }

  /** Hands a position (scope, open cases) to a new holder in one step (FR-ADM-01). */
  async transferPosition(caller: AuthUser, positionId: string, newHolderUserId: string) {
    const [pos] = await this.db.select().from(s.positions).where(eq(s.positions.id, positionId));
    if (!pos) throw new NotFoundError('Position');
    await this.assertCanManage(caller, pos.role, pos.scopeLevel, pos.scopeId);
    const [holder] = await this.db
      .select()
      .from(s.users)
      .where(and(eq(s.users.id, newHolderUserId), eq(s.users.isActive, true)));
    if (!holder) throw new NotFoundError('User');
    const previous = pos.holderUserId;
    await this.db.transaction(async (tx) => {
      await tx
        .update(s.positions)
        .set({ holderUserId: holder.id, updatedAt: new Date() })
        .where(eq(s.positions.id, positionId));
      // Open cases belong to the post, so they move with it (closed ones keep their history).
      await tx.execute(
        sql`update cases set owner_user_id = ${holder.id}, updated_at = now()
          where owner_position_id = ${positionId} and state not in ('resolved', 'dismissed')`,
      );
      if (previous) {
        await tx.execute(
          sql`update refresh_tokens set revoked_at = now() where position_id = ${positionId} and user_id = ${previous} and revoked_at is null`,
        );
      }
    });
    return { positionId, previousHolderUserId: previous, holderUserId: holder.id };
  }

  async setActive(caller: AuthUser, userId: string, active: boolean) {
    const positions = await this.db.select().from(s.positions).where(eq(s.positions.holderUserId, userId));
    if (!positions.length) throw new NotFoundError('User');
    for (const p of positions) await this.assertCanManage(caller, p.role, p.scopeLevel, p.scopeId);
    await this.db
      .update(s.users)
      .set({ isActive: active, updatedAt: new Date() })
      .where(eq(s.users.id, userId));
    if (!active)
      await this.db.execute(
        sql`update refresh_tokens set revoked_at = now() where user_id = ${userId} and revoked_at is null`,
      );
  }
}

/** Positions inside the caller's scope node (state sees all). */
function positionScopeSql(user: AuthUser): SQL {
  const p = s.positions;
  switch (user.scopeLevel) {
    case 'state':
      return sql`true`;
    case 'division':
      return sql`(
        (${p.scopeLevel} = 'division' and ${p.scopeId} = ${user.scopeId})
        or (${p.scopeLevel} = 'district' and ${p.scopeId} in (select id from districts where division_id = ${user.scopeId}))
        or (${p.scopeLevel} = 'institution' and ${p.scopeId} in (select i.id from institutions i join districts d on d.id = i.district_id where d.division_id = ${user.scopeId}))
        or (${p.scopeLevel} = 'squad' and ${p.scopeId} in (select q.id from squads q join institutions i on i.id = q.institution_id join districts d on d.id = i.district_id where d.division_id = ${user.scopeId})))`;
    case 'district':
      return sql`(
        (${p.scopeLevel} = 'district' and ${p.scopeId} = ${user.scopeId})
        or (${p.scopeLevel} = 'institution' and ${p.scopeId} in (select id from institutions where district_id = ${user.scopeId}))
        or (${p.scopeLevel} = 'squad' and ${p.scopeId} in (select q.id from squads q join institutions i on i.id = q.institution_id where i.district_id = ${user.scopeId})))`;
    case 'institution':
      return sql`(
        (${p.scopeLevel} = 'institution' and ${p.scopeId} = ${user.scopeId})
        or (${p.scopeLevel} = 'squad' and ${p.scopeId} in (select id from squads where institution_id = ${user.scopeId})))`;
    default:
      return sql`false`;
  }
}
