import { and, asc, eq, gte, lte, or, sql, type SQL } from 'drizzle-orm';
import type { CompetitionInput, CompetitionLevel } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import { ForbiddenError, NotFoundError, RuleViolationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

const c = s.competitions;
export type CompetitionRow = typeof c.$inferSelect;

export interface CalendarQuery {
  from?: string;
  to?: string;
  sportId?: string;
  level?: CompetitionLevel;
  status?: CompetitionRow['status'];
}

/** Levels a district-scope approver may decide; division-level events need division scope or higher. */
const DISTRICT_LEVELS: CompetitionLevel[] = ['institution', 'district'];

/**
 * The competition calendar (FR-CMP-01). Approved competitions are public to everyone with
 * `competitions.view`. A coach or institution head proposes; a district officer or higher, within scope,
 * approves. A proposal is visible to its proposer and to those who may decide it.
 */
export class CompetitionCalendar {
  constructor(
    private readonly db: DbOrTx,
    private readonly policy: PolicyService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser, q: CalendarQuery) {
    const visible = await this.visible(user);
    const where = [visible];
    if (q.from) where.push(gte(c.endOn, q.from));
    if (q.to) where.push(lte(c.startOn, q.to));
    if (q.sportId) where.push(eq(c.sportId, q.sportId));
    if (q.level) where.push(eq(c.level, q.level));
    if (q.status) where.push(eq(c.status, q.status));
    return this.select(and(...where)!)
      .orderBy(asc(c.startOn), asc(c.name))
      .limit(500);
  }

  async get(user: AuthUser, id: string, ex: DbOrTx = this.db) {
    const [row] = await this.select(and(eq(c.id, id), await this.visible(user))!, ex);
    if (!row) throw new NotFoundError('Competition');
    return { ...row, canDecide: row.status === 'proposed' && (await this.canDecide(user, row)) };
  }

  async create(user: AuthUser, input: CompetitionInput, tx: DbOrTx) {
    await this.policy.require(user, 'competitions.manage', tx);
    const [sport] = await tx.select({ id: s.sports.id }).from(s.sports).where(eq(s.sports.id, input.sportId));
    if (!sport) throw new NotFoundError('Sport');
    if (DISTRICT_LEVELS.includes(input.level) && !input.districtId)
      throw new RuleViolationError('district_required', 'Say which district holds this competition', [
        { path: 'districtId', message: 'Required for institution and district competitions' },
      ]);
    const approve = await this.canDecide(user, { level: input.level, districtId: input.districtId ?? null });
    const [row] = await tx
      .insert(c)
      .values({
        name: input.name,
        nameHi: input.nameHi ?? null,
        organiser: input.organiser ?? null,
        level: input.level,
        stream: input.stream,
        sportId: input.sportId,
        ageCategories: input.ageCategories,
        startOn: input.startOn,
        endOn: input.endOn,
        venue: input.venue ?? null,
        districtId: input.districtId ?? null,
        status: approve ? 'approved' : 'proposed',
        proposedBy: user.userId,
        approvedBy: approve ? user.userId : null,
        isDemo: user.demo,
      })
      .returning();
    return row!;
  }

  async decide(
    user: AuthUser,
    id: string,
    decision: 'approved' | 'rejected',
    note: string | null,
    tx: DbOrTx,
  ) {
    const comp = await this.get(user, id, tx);
    if (comp.status !== 'proposed')
      throw new RuleViolationError(
        'already_decided',
        'This competition has already been approved or rejected',
      );
    if (!(await this.canDecide(user, comp))) throw new ForbiddenError();
    const [row] = await tx
      .update(c)
      .set({
        status: decision,
        approvedBy: decision === 'approved' ? user.userId : null,
        updatedAt: new Date(),
      })
      .where(eq(c.id, id))
      .returning();
    await this.audit.append(
      {
        actorUserId: user.userId,
        actorRole: user.role,
        action: `competition.${decision}`,
        objectType: 'competition',
        objectId: id,
        details: { note },
      },
      tx,
    );
    return row!;
  }

  /** Whether the user may approve a competition of this level held in this district. */
  async canDecide(
    user: AuthUser,
    comp: { level: CompetitionLevel; districtId: string | null },
  ): Promise<boolean> {
    const rule = await this.policy.ruleFor(user.role, 'competitions.approve');
    if (!rule) return false;
    if (rule === 'state') return true;
    if (comp.level === 'division')
      return rule === 'div' && (await this.policy.containsNode(user, 'district', comp.districtId));
    if (!DISTRICT_LEVELS.includes(comp.level)) return false; // state and above: the Directorate
    return (
      (rule === 'dist' || rule === 'div') &&
      (await this.policy.containsNode(user, 'district', comp.districtId))
    );
  }

  /** Approved, or proposed by the user, or decidable by the user. */
  private async visible(user: AuthUser): Promise<SQL> {
    await this.policy.require(user, 'competitions.view');
    const rule = await this.policy.ruleFor(user.role, 'competitions.approve');
    const mine = or(eq(c.status, 'approved'), eq(c.proposedBy, user.userId))!;
    if (!rule) return mine;
    if (rule === 'state') return sql`true`;
    const inScope =
      rule === 'dist'
        ? sql`${c.districtId} = ${user.scopeId}`
        : sql`${c.districtId} in (select d.id from districts d where d.division_id = ${user.scopeId})`;
    return or(mine, inScope)!;
  }

  private select(where: SQL, ex: DbOrTx = this.db) {
    return ex
      .select({
        id: c.id,
        name: c.name,
        nameHi: c.nameHi,
        organiser: c.organiser,
        level: c.level,
        stream: c.stream,
        sportId: c.sportId,
        sportCode: s.sports.code,
        sportName: s.sports.name,
        sportNameHi: s.sports.nameHi,
        headToHead: s.sports.headToHead,
        ageCategories: c.ageCategories,
        startOn: c.startOn,
        endOn: c.endOn,
        venue: c.venue,
        districtId: c.districtId,
        districtName: s.districts.name,
        status: c.status,
        proposedBy: c.proposedBy,
        version: c.version,
        results: sql<number>`(select count(*)::int from competition_results r where r.competition_id = ${c.id} and r.superseded = 0)`,
      })
      .from(c)
      .innerJoin(s.sports, eq(s.sports.id, c.sportId))
      .leftJoin(s.districts, eq(s.districts.id, c.districtId))
      .where(and(where, sql`${c.deletedAt} is null`));
  }
}
