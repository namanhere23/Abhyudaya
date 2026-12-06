import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import type { SquadInput, SquadUpdate } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import {
  NotFoundError,
  PreconditionFailedError,
  RuleViolationError,
  ValidationError,
} from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import { todayIst } from './common';

const live = sql`${s.squadCoaches.validFrom} <= current_date and (${s.squadCoaches.validTo} is null or ${s.squadCoaches.validTo} >= current_date)`;

/**
 * Squads and effective-dated coach assignments (PRD FR-REG-06/07). Assignments are never deleted: ending one
 * sets `valid_to`, so a coach's history and a squad's past coaches stay visible.
 */
export class SquadService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
  ) {}

  async list(
    user: AuthUser,
    q: { institutionId?: string; sportId?: string; coachId?: string; active?: boolean },
  ) {
    const conds = [
      await this.policy.squadFilter(user, 'athletes.view'),
      isNull(s.squads.deletedAt),
      eq(s.squads.active, q.active ?? true),
    ];
    if (q.institutionId) conds.push(eq(s.squads.institutionId, q.institutionId));
    if (q.sportId) conds.push(eq(s.squads.sportId, q.sportId));
    if (q.coachId)
      conds.push(sql`${s.squads.id} in (select sc.squad_id from squad_coaches sc where sc.coach_id = ${q.coachId}
        and sc.valid_from <= current_date and (sc.valid_to is null or sc.valid_to >= current_date))`);
    return this.db
      .select({
        id: s.squads.id,
        name: s.squads.name,
        institutionId: s.squads.institutionId,
        institutionName: s.institutions.name,
        sportId: s.squads.sportId,
        sportName: s.sports.name,
        sportNameHi: s.sports.nameHi,
        ageBand: s.squads.ageBand,
        active: s.squads.active,
        athleteCount: sql<number>`(select count(*)::int from enrolments e where e.squad_id = ${s.squads.id} and e.status = 'active' and e.deleted_at is null)`,
        coachNames: sql<
          string[]
        >`array(select c.name_en from squad_coaches sc join coaches c on c.id = sc.coach_id
          where sc.squad_id = ${s.squads.id} and sc.deleted_at is null
            and sc.valid_from <= current_date and (sc.valid_to is null or sc.valid_to >= current_date) order by sc.role, c.name_en)`,
      })
      .from(s.squads)
      .innerJoin(s.institutions, eq(s.institutions.id, s.squads.institutionId))
      .innerJoin(s.sports, eq(s.sports.id, s.squads.sportId))
      .where(and(...conds))
      .orderBy(asc(s.institutions.name), asc(s.squads.name));
  }

  async get(user: AuthUser, id: string) {
    await this.policy.assertSquad(user, 'athletes.view', id);
    const [row] = await this.db
      .select({
        q: s.squads,
        institutionName: s.institutions.name,
        sportName: s.sports.name,
        sportNameHi: s.sports.nameHi,
      })
      .from(s.squads)
      .innerJoin(s.institutions, eq(s.institutions.id, s.squads.institutionId))
      .innerJoin(s.sports, eq(s.sports.id, s.squads.sportId))
      .where(eq(s.squads.id, id));
    if (!row) throw new NotFoundError('Squad');
    const athleteFilter = await this.policy.athleteFilter(user, 'athletes.view');
    const [assignments, athletes] = await Promise.all([
      this.db
        .select({
          id: s.squadCoaches.id,
          coachId: s.squadCoaches.coachId,
          coachName: s.coaches.nameEn,
          coachNameHi: s.coaches.nameHi,
          coachHumanId: s.coaches.humanId,
          role: s.squadCoaches.role,
          validFrom: s.squadCoaches.validFrom,
          validTo: s.squadCoaches.validTo,
          current: sql<boolean>`${live}`,
        })
        .from(s.squadCoaches)
        .innerJoin(s.coaches, eq(s.coaches.id, s.squadCoaches.coachId))
        .where(and(eq(s.squadCoaches.squadId, id), isNull(s.squadCoaches.deletedAt)))
        .orderBy(desc(s.squadCoaches.validFrom)),
      this.db
        .select({
          id: s.athletes.id,
          humanId: s.athletes.humanId,
          nameEn: s.athletes.nameEn,
          nameHi: s.athletes.nameHi,
          dateOfBirth: s.athletes.dateOfBirth,
          sex: s.athletes.sex,
          consentStatus: s.athletes.consentStatus,
          startOn: s.enrolments.startOn,
        })
        .from(s.enrolments)
        .innerJoin(s.athletes, eq(s.athletes.id, s.enrolments.athleteId))
        .where(
          and(
            eq(s.enrolments.squadId, id),
            eq(s.enrolments.status, 'active'),
            isNull(s.enrolments.deletedAt),
            athleteFilter,
          ),
        )
        .orderBy(asc(s.athletes.nameEn)),
    ]);
    const q = row.q;
    return {
      id: q.id,
      name: q.name,
      institutionId: q.institutionId,
      institutionName: row.institutionName,
      sportId: q.sportId,
      sportName: row.sportName,
      sportNameHi: row.sportNameHi,
      ageBand: q.ageBand,
      timetable: q.timetable,
      active: q.active,
      version: q.version,
      assignments,
      athletes,
    };
  }

  /* ---------------------------------- write ---------------------------------- */

  private async assertManageInstitution(user: AuthUser, institutionId: string, ex: DbOrTx) {
    const filter = await this.policy.institutionFilter(user, 'coaches.manage', ex);
    const [inst] = await ex
      .select({ id: s.institutions.id })
      .from(s.institutions)
      .where(and(eq(s.institutions.id, institutionId), filter));
    if (!inst)
      throw new ValidationError('That institution is outside your area', [
        { path: 'institutionId', message: 'Choose an institution you manage' },
      ]);
  }

  private async squadForManage(user: AuthUser, squadId: string, ex: DbOrTx) {
    const [q] = await ex
      .select()
      .from(s.squads)
      .where(and(eq(s.squads.id, squadId), isNull(s.squads.deletedAt)));
    if (!q) throw new NotFoundError('Squad');
    const filter = await this.policy.institutionFilter(user, 'coaches.manage', ex);
    const [ok] = await ex
      .select({ id: s.institutions.id })
      .from(s.institutions)
      .where(and(eq(s.institutions.id, q.institutionId), filter));
    if (!ok) throw new NotFoundError('Squad');
    return q;
  }

  async create(user: AuthUser, input: SquadInput) {
    return this.db.transaction((tx) => this.createIn(user, input, tx));
  }

  async createIn(user: AuthUser, input: SquadInput, tx: DbOrTx) {
    {
      await this.assertManageInstitution(user, input.institutionId, tx);
      const [offered] = await tx
        .select({ id: s.institutionSports.id })
        .from(s.institutionSports)
        .where(
          and(
            eq(s.institutionSports.institutionId, input.institutionId),
            eq(s.institutionSports.sportId, input.sportId),
          ),
        );
      if (!offered)
        throw new RuleViolationError('sport_not_offered', 'The institution does not offer this sport', [
          { path: 'sportId', message: 'Add the sport to the institution first' },
        ]);
      const [row] = await tx
        .insert(s.squads)
        .values({
          institutionId: input.institutionId,
          sportId: input.sportId,
          name: input.name.trim(),
          ageBand: input.ageBand ?? null,
          timetable: input.timetable,
          isDemo: user.demo,
        })
        .returning();
      for (const coachId of new Set(input.coachIds))
        await this.assignIn(user, row!.id, { coachId, role: 'head', validFrom: todayIst() }, tx);
      return { id: row!.id };
    }
  }

  async update(user: AuthUser, id: string, patch: SquadUpdate) {
    return this.db.transaction(async (tx) => {
      const cur = await this.squadForManage(user, id, tx);
      if (cur.version !== patch.version) throw new PreconditionFailedError();
      const { version, ...fields } = patch;
      if (fields.sportId && fields.sportId !== cur.sportId)
        throw new RuleViolationError('sport_fixed', 'A squad keeps its sport; create a new squad instead');
      const [row] = await tx
        .update(s.squads)
        .set({ ...fields, updatedAt: new Date() })
        .where(and(eq(s.squads.id, id), eq(s.squads.version, version)))
        .returning({ id: s.squads.id, version: s.squads.version });
      if (!row) throw new PreconditionFailedError();
      return row;
    });
  }

  private async assignIn(
    user: AuthUser,
    squadId: string,
    a: { coachId: string; role: 'head' | 'assistant'; validFrom: string },
    ex: DbOrTx,
  ) {
    const coachFilter = await this.policy.coachFilter(user, 'coaches.manage', ex);
    const [coach] = await ex
      .select({ id: s.coaches.id, active: s.coaches.active })
      .from(s.coaches)
      .where(and(eq(s.coaches.id, a.coachId), coachFilter));
    if (!coach || !coach.active)
      throw new ValidationError('Choose an active coach you manage', [
        { path: 'coachId', message: 'Choose an active coach you manage' },
      ]);
    const [open] = await ex
      .select({ id: s.squadCoaches.id })
      .from(s.squadCoaches)
      .where(
        and(
          eq(s.squadCoaches.squadId, squadId),
          eq(s.squadCoaches.coachId, a.coachId),
          isNull(s.squadCoaches.deletedAt),
          sql`(${s.squadCoaches.validTo} is null or ${s.squadCoaches.validTo} >= ${a.validFrom})`,
        ),
      );
    if (open)
      throw new RuleViolationError(
        'already_assigned',
        'This coach is already assigned to the squad for that period',
      );
    const [row] = await ex
      .insert(s.squadCoaches)
      .values({ squadId, coachId: a.coachId, role: a.role, validFrom: a.validFrom })
      .returning({ id: s.squadCoaches.id });
    return row!;
  }

  async assign(
    user: AuthUser,
    squadId: string,
    a: { coachId: string; role: 'head' | 'assistant'; validFrom: string },
  ) {
    return this.db.transaction(async (tx) => {
      await this.squadForManage(user, squadId, tx);
      return this.assignIn(user, squadId, a, tx);
    });
  }

  async endAssignment(user: AuthUser, squadId: string, assignmentId: string, validTo: string) {
    return this.db.transaction(async (tx) => {
      await this.squadForManage(user, squadId, tx);
      const [cur] = await tx
        .select()
        .from(s.squadCoaches)
        .where(
          and(
            eq(s.squadCoaches.id, assignmentId),
            eq(s.squadCoaches.squadId, squadId),
            isNull(s.squadCoaches.deletedAt),
          ),
        );
      if (!cur) throw new NotFoundError('Assignment');
      if (cur.validTo && cur.validTo < todayIst())
        throw new RuleViolationError('assignment_ended', 'This assignment has already ended');
      if (validTo < cur.validFrom)
        throw new ValidationError('The end date is before the start', [
          { path: 'validTo', message: `On or after ${cur.validFrom}` },
        ]);
      await tx
        .update(s.squadCoaches)
        .set({ validTo, updatedAt: new Date() })
        .where(eq(s.squadCoaches.id, assignmentId));
      return { id: assignmentId };
    });
  }
}
