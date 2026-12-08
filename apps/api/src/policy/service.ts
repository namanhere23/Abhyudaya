import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { Role, ScopeLevel } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from '../lib/errors';
import type { ConfigService } from '../modules/config/service';
import { athleteScope, breakGlass, coachScope, eventScope, institutionScope, squadScope } from './scope';
import { levelRank, RULE_MAX_LEVEL, type AuthUser, type GrantRule } from './types';

/**
 * Central authorisation (AGENTS.md §3): role → capability grants come from `capability_grants`
 * (seeded from PRD §20.3 and editable), scope and relationship checks are applied as SQL filters so
 * list queries and single-record reads use the same rule.
 */
export class PolicyService {
  private grants = new Map<Role, Map<string, GrantRule>>();
  private loadedAt = 0;

  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly ttlMs = 30_000,
  ) {}

  /**
   * `ex` lets a caller inside a transaction refresh the cache through that transaction: on PGlite a query
   * through the shared handle waits for the open transaction and never returns.
   */
  async load(force = false, ex: DbOrTx = this.db): Promise<void> {
    if (!force && Date.now() - this.loadedAt < this.ttlMs && this.grants.size) return;
    const rows = await ex.select().from(s.capabilityGrants);
    const next = new Map<Role, Map<string, GrantRule>>();
    for (const r of rows) {
      if (!next.has(r.role)) next.set(r.role, new Map());
      next.get(r.role)!.set(r.capability, r.rule as GrantRule);
    }
    this.grants = next;
    this.loadedAt = Date.now();
  }

  /** The rule a role holds for a capability, or undefined (deny by default). */
  async ruleFor(role: Role, capability: string, ex?: DbOrTx): Promise<GrantRule | undefined> {
    await this.load(false, ex);
    return this.grants.get(role)?.get(capability);
  }

  async capabilitiesFor(role: Role): Promise<Record<string, GrantRule>> {
    await this.load();
    return Object.fromEntries(this.grants.get(role) ?? []);
  }

  async knownCapabilities(): Promise<Set<string>> {
    await this.load();
    return new Set([...this.grants.values()].flatMap((m) => [...m.keys()]));
  }

  /** Throws 401/403 unless the user's role holds the capability; returns the rule. */
  async require(user: AuthUser | null, capability: string, ex?: DbOrTx): Promise<GrantRule> {
    if (!user) throw new UnauthorizedError();
    const rule = await this.ruleFor(user.role, capability, ex);
    if (!rule) throw new ForbiddenError();
    return rule;
  }

  /* ----------------------------- row filters ----------------------------- */

  /** Selection events are owned by a state/division, independently of their candidate pool. */
  async selectionManagerFilter(
    user: AuthUser,
    ex: DbOrTx = this.db,
    level: SQL = sql`${s.selectionEvents.scopeLevel}`,
    id: SQL = sql`${s.selectionEvents.scopeId}`,
  ): Promise<SQL> {
    const rule = await this.ruleFor(user.role, 'selection.manage', ex);
    const max = rule && RULE_MAX_LEVEL[rule];
    if (!max || levelRank(user.scopeLevel) > levelRank(max)) return sql`false`;
    if (user.scopeLevel === 'state')
      return sql`(${level} = 'state' or (${level} = 'division' and ${id} is not null))`;
    if (user.scopeLevel === 'division' && user.scopeId)
      return sql`(${level} = 'division' and ${id} = ${user.scopeId})`;
    return sql`false`;
  }

  async athleteFilter(user: AuthUser, capability: string, ex?: DbOrTx): Promise<SQL> {
    const rule = await this.require(user, capability, ex);
    return sql`(${athleteScope(user, rule)} or ${breakGlass(user, 'athlete', s.athletes.id)})`;
  }

  async coachFilter(user: AuthUser, capability: string, ex?: DbOrTx): Promise<SQL> {
    return coachScope(user, await this.require(user, capability, ex));
  }

  async institutionFilter(user: AuthUser, capability: string, ex?: DbOrTx): Promise<SQL> {
    return institutionScope(user, await this.require(user, capability, ex));
  }

  async squadFilter(user: AuthUser, capability: string, ex?: DbOrTx): Promise<SQL> {
    return squadScope(user, await this.require(user, capability, ex));
  }

  async eventFilter(user: AuthUser, capability: string, ex?: DbOrTx): Promise<SQL> {
    return eventScope(user, await this.require(user, capability, ex));
  }

  /** 404 when the assessment event is outside scope or deleted. */
  async assertEvent(
    user: AuthUser,
    capability: string,
    eventId: string,
    ex: DbOrTx = this.db,
  ): Promise<void> {
    const filter = await this.eventFilter(user, capability, ex);
    const rows = await ex
      .select({ id: s.assessmentEvents.id })
      .from(s.assessmentEvents)
      .where(and(eq(s.assessmentEvents.id, eventId), sql`${s.assessmentEvents.deletedAt} is null`, filter))
      .limit(1);
    if (!rows.length) throw new NotFoundError('Assessment event');
  }

  async assertSquad(
    user: AuthUser,
    capability: string,
    squadId: string,
    ex: DbOrTx = this.db,
  ): Promise<void> {
    const filter = await this.squadFilter(user, capability, ex);
    const rows = await ex
      .select({ id: s.squads.id })
      .from(s.squads)
      .where(and(eq(s.squads.id, squadId), sql`${s.squads.deletedAt} is null`, filter))
      .limit(1);
    if (!rows.length) throw new NotFoundError('Squad');
  }

  /** 404 (not 403) when the athlete is outside scope, so existence is not revealed. */
  async assertAthlete(
    user: AuthUser,
    capability: string,
    athleteId: string,
    ex: DbOrTx = this.db,
  ): Promise<void> {
    const filter = await this.athleteFilter(user, capability, ex);
    const rows = await ex
      .select({ id: s.athletes.id })
      .from(s.athletes)
      .where(and(eq(s.athletes.id, athleteId), sql`${s.athletes.deletedAt} is null`, filter))
      .limit(1);
    if (!rows.length) throw new NotFoundError('Athlete');
  }

  async assertCoach(
    user: AuthUser,
    capability: string,
    coachId: string,
    ex: DbOrTx = this.db,
  ): Promise<void> {
    const filter = await this.coachFilter(user, capability, ex);
    const rows = await ex
      .select({ id: s.coaches.id })
      .from(s.coaches)
      .where(and(eq(s.coaches.id, coachId), filter))
      .limit(1);
    if (!rows.length) throw new NotFoundError('Coach');
  }

  async assertInstitution(
    user: AuthUser,
    capability: string,
    institutionId: string,
    ex: DbOrTx = this.db,
  ): Promise<void> {
    const filter = await this.institutionFilter(user, capability, ex);
    const rows = await ex
      .select({ id: s.institutions.id })
      .from(s.institutions)
      .where(and(eq(s.institutions.id, institutionId), filter))
      .limit(1);
    if (!rows.length) throw new NotFoundError('Institution');
  }

  /* ------------------------------ break-glass ------------------------------ */

  /** Emergency access to one athlete outside scope: reason required, time-boxed, always audited. */
  async grantBreakGlass(user: AuthUser, athleteId: string, reason: string, now = new Date()) {
    await this.require(user, 'break_glass.use');
    if (reason.trim().length < 10)
      throw new ValidationError('Describe the emergency (at least 10 characters)');
    const exists = await this.db
      .select({ id: s.athletes.id })
      .from(s.athletes)
      .where(eq(s.athletes.id, athleteId))
      .limit(1);
    if (!exists.length) throw new NotFoundError('Athlete');
    const hours = await this.config.getNumber('auth.break_glass_hours');
    const expiresAt = new Date(now.getTime() + hours * 3_600_000);
    const [row] = await this.db
      .insert(s.breakGlassGrants)
      .values({
        userId: user.userId,
        subjectType: 'athlete',
        subjectId: athleteId,
        reason: reason.trim(),
        expiresAt,
      })
      .returning();
    return row!;
  }

  /* ------------------------------ scope nodes ------------------------------ */

  /** Whether a scope node (level + id) lies within the user's own position scope. */
  async containsNode(user: AuthUser, level: ScopeLevel, id: string | null): Promise<boolean> {
    if (user.scopeLevel === 'state') return true;
    if (levelRank(level) > levelRank(user.scopeLevel)) return false;
    if (level === user.scopeLevel) return id === user.scopeId;
    const res = await this.db.execute(sql`select ${nodeDivisionDistrictInstitution(level, id)} as path`);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const path = ((res as any).rows[0]?.path ?? null) as {
      division: string;
      district: string;
      institution: string | null;
    } | null;
    if (!path) return false;
    if (user.scopeLevel === 'division') return path.division === user.scopeId;
    if (user.scopeLevel === 'district') return path.district === user.scopeId;
    if (user.scopeLevel === 'institution') return path.institution === user.scopeId;
    return false;
  }
}

/** JSON {division, district, institution} for a node below district level (or a district). */
function nodeDivisionDistrictInstitution(level: ScopeLevel, id: string | null): SQL {
  switch (level) {
    case 'district':
      return sql`(select json_build_object('division', d.division_id, 'district', d.id, 'institution', null) from districts d where d.id = ${id})`;
    case 'institution':
      return sql`(select json_build_object('division', d.division_id, 'district', d.id, 'institution', i.id) from institutions i join districts d on d.id = i.district_id where i.id = ${id})`;
    case 'squad':
      return sql`(select json_build_object('division', d.division_id, 'district', d.id, 'institution', i.id) from squads q join institutions i on i.id = q.institution_id join districts d on d.id = i.district_id where q.id = ${id})`;
    case 'self':
      return sql`(select json_build_object('division', d.division_id, 'district', d.id, 'institution', i.id) from athletes a join institutions i on i.id = a.primary_institution_id join districts d on d.id = i.district_id where a.id = ${id})`;
    default:
      return sql`null`;
  }
}
