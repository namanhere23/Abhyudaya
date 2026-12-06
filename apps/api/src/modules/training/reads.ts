import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { allowsPurpose, istToday, needsApproval } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { ForbiddenError, NotFoundError } from '../../lib/errors';
import type { ConfigService } from '../config/service';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

/** Sessions that count in summaries: no approval needed, or approved (FR-TRN-04). */
export const countedSession = sql`${s.trainingSessions.deletedAt} is null and ${s.trainingSessions.approvalStatus} in ('not_required', 'approved')`;

const presentCount = sql<number>`(select count(*)::int from attendance a where a.session_id = ${s.trainingSessions.id} and a.deleted_at is null and a.status = 'present')`;
const markedCount = sql<number>`(select count(*)::int from attendance a where a.session_id = ${s.trainingSessions.id} and a.deleted_at is null)`;

export interface SessionQuery {
  squadId?: string;
  from?: string;
  to?: string;
  approval?: 'not_required' | 'pending' | 'approved' | 'rejected';
  limit: number;
}

/** Read side of the training log: lists, one session with its roster, edit history and the Today view. */
export class TrainingReads {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async list(user: AuthUser, q: SessionQuery) {
    const filter = await this.policy.squadFilter(user, 'training.view');
    const t = s.trainingSessions;
    return this.db
      .select({
        id: t.id,
        squadId: t.squadId,
        squadName: s.squads.name,
        institutionName: s.institutions.name,
        sessionDate: t.sessionDate,
        startTime: t.startTime,
        actualMinutes: t.actualMinutes,
        squadRpe: t.squadRpe,
        load: t.load,
        typeTags: t.typeTags,
        source: t.source,
        approvalStatus: t.approvalStatus,
        present: presentCount,
        marked: markedCount,
        version: t.version,
      })
      .from(t)
      .innerJoin(s.squads, eq(s.squads.id, t.squadId))
      .innerJoin(s.institutions, eq(s.institutions.id, s.squads.institutionId))
      .where(
        and(
          isNull(t.deletedAt),
          filter,
          q.squadId ? eq(t.squadId, q.squadId) : undefined,
          q.from ? gte(t.sessionDate, q.from) : undefined,
          q.to ? lte(t.sessionDate, q.to) : undefined,
          q.approval ? eq(t.approvalStatus, q.approval) : undefined,
        ),
      )
      .orderBy(desc(t.sessionDate), desc(t.createdAt))
      .limit(q.limit);
  }

  /** One session with everyone who can be marked (and anyone already marked), consent and permissions. */
  async get(user: AuthUser, id: string) {
    const [session] = await this.db
      .select({ row: s.trainingSessions, squadName: s.squads.name, institutionId: s.squads.institutionId })
      .from(s.trainingSessions)
      .innerJoin(s.squads, eq(s.squads.id, s.trainingSessions.squadId))
      .where(and(eq(s.trainingSessions.id, id), isNull(s.trainingSessions.deletedAt)));
    if (!session) throw new NotFoundError('Training session');
    await this.policy.assertSquad(user, 'training.view', session.row.squadId);
    const roster = await this.roster(session.row.squadId, id);
    const lateDays = await this.config.getNumber('training.late_entry_days');
    return {
      ...session.row,
      squadName: session.squadName,
      roster,
      late: needsApproval(session.row.sessionDate, istToday(this.now()), lateDays),
      canEdit: await this.may(user, 'training.record', session.row.squadId),
      canApprove: await this.may(user, 'training.approve', session.row.squadId),
    };
  }

  /** A squad and who can be marked, for logging a new session (templates are filtered by its sport). */
  async squadRoster(user: AuthUser, squadId: string) {
    await this.policy.assertSquad(user, 'training.view', squadId);
    const [squad] = await this.db
      .select({
        squadId: s.squads.id,
        name: s.squads.name,
        sportId: s.squads.sportId,
        institutionName: s.institutions.name,
        timetable: s.squads.timetable,
      })
      .from(s.squads)
      .innerJoin(s.institutions, eq(s.institutions.id, s.squads.institutionId))
      .where(eq(s.squads.id, squadId));
    if (!squad) throw new NotFoundError('Squad');
    const lateDays = await this.config.getNumber('training.late_entry_days');
    return {
      ...squad,
      lateEntryDays: lateDays,
      canEdit: await this.may(user, 'training.record', squadId),
      roster: await this.roster(squadId),
    };
  }

  /** Athletes of a squad who can be marked (active or on leave), plus anyone already marked for the session. */
  async roster(squadId: string, sessionId?: string) {
    const a = s.athletes;
    const enrolled = this.db
      .select({ athleteId: s.enrolments.athleteId })
      .from(s.enrolments)
      .where(
        and(
          eq(s.enrolments.squadId, squadId),
          isNull(s.enrolments.deletedAt),
          inArray(s.enrolments.status, ['active', 'on_leave']),
        ),
      );
    const marked = sessionId
      ? this.db
          .select({ athleteId: s.attendance.athleteId })
          .from(s.attendance)
          .where(and(eq(s.attendance.sessionId, sessionId), isNull(s.attendance.deletedAt)))
      : null;
    const rows = await this.db
      .select({
        id: a.id,
        humanId: a.humanId,
        nameEn: a.nameEn,
        nameHi: a.nameHi,
        consentPurposes: a.consentPurposes,
        onLeave: sql<boolean>`exists (select 1 from enrolments e where e.athlete_id = ${a.id} and e.squad_id = ${squadId} and e.status = 'on_leave' and e.deleted_at is null)`,
      })
      .from(a)
      .where(
        and(
          isNull(a.deletedAt),
          marked ? or(inArray(a.id, enrolled), inArray(a.id, marked)) : inArray(a.id, enrolled),
        ),
      )
      .orderBy(asc(a.nameEn));
    const marks = sessionId
      ? await this.db
          .select()
          .from(s.attendance)
          .where(and(eq(s.attendance.sessionId, sessionId), isNull(s.attendance.deletedAt)))
      : [];
    const byAthlete = new Map(marks.map((m) => [m.athleteId, m]));
    return rows.map(({ consentPurposes, ...r }) => {
      const m = byAthlete.get(r.id);
      return {
        ...r,
        canRecord: allowsPurpose(consentPurposes),
        mark: m ? { status: m.status, reason: m.reason, rpe: m.rpe } : null,
      };
    });
  }

  /** Every change to a session and its marks, oldest first, from the audit trail (FR-TRN-04). */
  async history(user: AuthUser, id: string) {
    const [session] = await this.db
      .select({ squadId: s.trainingSessions.squadId })
      .from(s.trainingSessions)
      .where(eq(s.trainingSessions.id, id));
    if (!session) throw new NotFoundError('Training session');
    await this.policy.assertSquad(user, 'training.view', session.squadId);
    const e = s.auditEvents;
    const rows = await this.db
      .select({
        seq: e.seq,
        at: e.at,
        action: e.action,
        actorRole: e.actorRole,
        actorName: s.users.displayName,
        details: e.details,
      })
      .from(e)
      .leftJoin(s.users, eq(s.users.id, e.actorUserId))
      .where(
        or(
          and(eq(e.objectType, 'training_session'), eq(e.objectId, id)),
          and(eq(e.objectType, 'attendance'), sql`${e.details}->>'sessionId' = ${id}`),
        ),
      )
      .orderBy(asc(e.seq));
    const athleteIds = [
      ...new Set(rows.map((r) => (r.details as { athleteId?: string } | null)?.athleteId).filter(Boolean)),
    ] as string[];
    const names = athleteIds.length
      ? await this.db
          .select({ id: s.athletes.id, nameEn: s.athletes.nameEn, nameHi: s.athletes.nameHi })
          .from(s.athletes)
          .where(inArray(s.athletes.id, athleteIds))
      : [];
    const byId = new Map(names.map((n) => [n.id, n]));
    return rows.map((r) => {
      const athleteId = (r.details as { athleteId?: string } | null)?.athleteId;
      const who = athleteId ? byId.get(athleteId) : undefined;
      return {
        at: r.at.toISOString(),
        action: r.action,
        actorRole: r.actorRole,
        actorName: r.actorName,
        athleteName: who?.nameEn ?? null,
        athleteNameHi: who?.nameHi ?? null,
        details: r.details ?? {},
      };
    });
  }

  /**
   * Today (PRD §10.1): the user's squads with the sessions their timetables schedule for the day, what has
   * been logged, and the follow-ups waiting (approvals, open injuries, wellness red flags).
   */
  async today(user: AuthUser, date?: string) {
    const day = date ?? istToday(this.now());
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday, as in squad timetables
    const capability = (await this.policy.ruleFor(user.role, 'training.record'))
      ? 'training.record'
      : 'training.view';
    const filter = await this.policy.squadFilter(user, capability);
    const squads = await this.db
      .select({
        id: s.squads.id,
        name: s.squads.name,
        timetable: s.squads.timetable,
        institutionName: s.institutions.name,
        athleteCount: sql<number>`(select count(*)::int from enrolments e where e.squad_id = ${s.squads.id} and e.status = 'active' and e.deleted_at is null)`,
      })
      .from(s.squads)
      .innerJoin(s.institutions, eq(s.institutions.id, s.squads.institutionId))
      .where(and(isNull(s.squads.deletedAt), eq(s.squads.active, true), filter))
      .orderBy(asc(s.squads.name))
      .limit(200);
    const ids = squads.map((q) => q.id);
    const sessions = ids.length
      ? await this.db
          .select({
            id: s.trainingSessions.id,
            squadId: s.trainingSessions.squadId,
            startTime: s.trainingSessions.startTime,
            actualMinutes: s.trainingSessions.actualMinutes,
            approvalStatus: s.trainingSessions.approvalStatus,
            present: presentCount,
            marked: markedCount,
          })
          .from(s.trainingSessions)
          .where(
            and(
              inArray(s.trainingSessions.squadId, ids),
              eq(s.trainingSessions.sessionDate, day),
              isNull(s.trainingSessions.deletedAt),
            ),
          )
      : [];
    return {
      date: day,
      squads: squads.map((q) => ({
        id: q.id,
        name: q.name,
        institutionName: q.institutionName,
        athleteCount: q.athleteCount,
        scheduled: q.timetable.filter((slot) => slot.weekday === weekday),
        sessions: sessions.filter((x) => x.squadId === q.id).map(({ squadId: _squad, ...x }) => x),
      })),
      tasks: await this.tasks(user),
    };
  }

  private async tasks(user: AuthUser) {
    const pendingApprovals = (await this.policy.ruleFor(user.role, 'training.approve'))
      ? await this.count(
          sql`select count(*)::int as n from training_sessions t join squads on squads.id = t.squad_id
              where t.deleted_at is null and t.approval_status = 'pending' and ${await this.policy.squadFilter(user, 'training.approve')}`,
        )
      : 0;
    if (!(await this.policy.ruleFor(user.role, 'athletes.view')))
      return { pendingApprovals, openInjuries: 0, wellnessFlags: 0 };
    const athletes = await this.policy.athleteFilter(user, 'athletes.view');
    const openInjuries = await this.count(
      sql`select count(*)::int as n from injuries i join athletes on athletes.id = i.athlete_id
          where i.deleted_at is null and i.returned_on is null and ${athletes}`,
    );
    const wellnessFlags = await this.count(
      sql`select count(*)::int as n from wellness_checkins w join athletes on athletes.id = w.athlete_id
          where w.deleted_at is null and w.red_flag = 1 and w.followed_up_at is null
            and w.checkin_date >= (current_date - 7) and ${athletes}`,
    );
    return { pendingApprovals, openInjuries, wellnessFlags };
  }

  private async count(query: ReturnType<typeof sql>): Promise<number> {
    const res = (await this.db.execute(query)) as unknown as { rows: { n: number }[] };
    return res.rows[0]?.n ?? 0;
  }

  private async may(user: AuthUser, capability: string, squadId: string): Promise<boolean> {
    try {
      await this.policy.assertSquad(user, capability, squadId);
      return true;
    } catch (err) {
      if (err instanceof ForbiddenError || err instanceof NotFoundError) return false;
      throw err;
    }
  }
}
