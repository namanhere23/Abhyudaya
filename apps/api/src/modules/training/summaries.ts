import { and, asc, eq, gte, inArray, isNull } from 'drizzle-orm';
import {
  absenceFlag,
  addDays,
  athleteSessionLoad,
  isoDate,
  istToday,
  summarizeAttendance,
  weeklyLoad,
  type AbsenceRuleParams,
  type AttendanceStatus,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { ConfigService } from '../config/service';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import { countedSession } from './reads';

/** Weeks of load shown on charts. */
const LOAD_WEEKS = 12;

interface MarkRow {
  athleteId: string;
  sessionId: string;
  sessionDate: string;
  status: AttendanceStatus;
  rpe: number | null;
  squadRpe: number;
  actualMinutes: number;
}

/**
 * Attendance and load summaries (FR-TRN-05): per athlete, squad and institution. Absence flags use the
 * thresholds of the `absence` alert rule, so the summary and the alert agree; the alerts module raises the
 * alert itself.
 */
export class TrainingSummaries {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async athlete(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, 'training.view', athleteId);
    const today = istToday(this.now());
    const seasonStart = await this.seasonStart(today);
    const since = minDate(seasonStart, isoDate(addDays(today, -7 * LOAD_WEEKS + 1)));
    const marks = await this.marks({ athleteIds: [athleteId] }, since);
    const last4 = marks.filter((m) => m.sessionDate >= isoDate(addDays(today, -27)));
    const summary4w = summarizeAttendance(last4);
    const rule = await this.absenceRule();
    const injuries = await this.db
      .select({
        occurredOn: s.injuries.occurredOn,
        returnedOn: s.injuries.returnedOn,
        trainingImpact: s.injuries.trainingImpact,
      })
      .from(s.injuries)
      .where(and(eq(s.injuries.athleteId, athleteId), isNull(s.injuries.deletedAt)))
      .orderBy(asc(s.injuries.occurredOn));
    return {
      athleteId,
      last4Weeks: summary4w,
      season: {
        from: seasonStart,
        ...summarizeAttendance(marks.filter((m) => m.sessionDate >= seasonStart)),
      },
      flag: rule ? absenceFlag(summary4w, rule) : null,
      weeklyLoad: weeklyLoad(
        marks.map((m) => ({ sessionDate: m.sessionDate, load: athleteSessionLoad(m, m) })),
        LOAD_WEEKS,
        today,
      ),
      injuryPeriods: injuries,
    };
  }

  async squad(user: AuthUser, squadId: string, weeks: number) {
    await this.policy.assertSquad(user, 'training.view', squadId);
    const today = istToday(this.now());
    const from = isoDate(addDays(today, -7 * weeks + 1));
    const athletes = await this.db
      .select({
        id: s.athletes.id,
        humanId: s.athletes.humanId,
        nameEn: s.athletes.nameEn,
        nameHi: s.athletes.nameHi,
      })
      .from(s.enrolments)
      .innerJoin(s.athletes, eq(s.athletes.id, s.enrolments.athleteId))
      .where(
        and(
          eq(s.enrolments.squadId, squadId),
          eq(s.enrolments.status, 'active'),
          isNull(s.enrolments.deletedAt),
          isNull(s.athletes.deletedAt),
        ),
      )
      .orderBy(asc(s.athletes.nameEn));
    const marks = await this.marks({ squadId }, from);
    const rule = await this.absenceRule();
    const sessions = await this.sessionLoads([squadId], isoDate(addDays(today, -7 * LOAD_WEEKS + 1)));
    const inWindow = sessions.filter((x) => x.sessionDate >= from);
    const rows = athletes.map((a) => {
      const summary = summarizeAttendance(marks.filter((m) => m.athleteId === a.id));
      return { ...a, ...summary, flag: rule ? absenceFlag(summary, rule) : null };
    });
    return {
      squadId,
      from,
      to: today,
      sessions: inWindow.length,
      minutes: inWindow.reduce((sum, x) => sum + x.actualMinutes, 0),
      attendanceRate: rate(marks),
      athletes: rows,
      flagged: rows.filter((r) => r.flag).length,
      weeklyLoad: weeklyLoad(sessions, LOAD_WEEKS, today),
    };
  }

  async institution(user: AuthUser, institutionId: string, weeks: number) {
    await this.policy.assertInstitution(user, 'training.view', institutionId);
    const today = istToday(this.now());
    const from = isoDate(addDays(today, -7 * weeks + 1));
    const filter = await this.policy.squadFilter(user, 'training.view');
    const squads = await this.db
      .select({ id: s.squads.id, name: s.squads.name })
      .from(s.squads)
      .where(
        and(
          eq(s.squads.institutionId, institutionId),
          isNull(s.squads.deletedAt),
          eq(s.squads.active, true),
          filter,
        ),
      )
      .orderBy(asc(s.squads.name));
    const ids = squads.map((q) => q.id);
    const sessions = ids.length ? await this.sessionLoads(ids, from) : [];
    const marks = ids.length ? await this.marks({ squadIds: ids }, from) : [];
    const rule = await this.absenceRule();
    return {
      institutionId,
      from,
      to: today,
      squads: squads.map((q) => {
        const own = sessions.filter((x) => x.squadId === q.id);
        const squadMarks = marks.filter((m) => m.squadId === q.id);
        const byAthlete = new Map<string, MarkRow[]>();
        for (const m of squadMarks) byAthlete.set(m.athleteId, [...(byAthlete.get(m.athleteId) ?? []), m]);
        const flagged = rule
          ? [...byAthlete.values()].filter((ms) => absenceFlag(summarizeAttendance(ms), rule)).length
          : 0;
        return {
          squadId: q.id,
          name: q.name,
          sessions: own.length,
          minutes: own.reduce((sum, x) => sum + x.actualMinutes, 0),
          load: Math.round(own.reduce((sum, x) => sum + x.load, 0)),
          attendanceRate: rate(squadMarks),
          flagged,
        };
      }),
    };
  }

  private async marks(
    where: { athleteIds?: string[]; squadId?: string; squadIds?: string[] },
    from: string,
  ): Promise<(MarkRow & { squadId: string })[]> {
    const t = s.trainingSessions;
    return this.db
      .select({
        athleteId: s.attendance.athleteId,
        sessionId: t.id,
        squadId: t.squadId,
        sessionDate: t.sessionDate,
        status: s.attendance.status,
        rpe: s.attendance.rpe,
        squadRpe: t.squadRpe,
        actualMinutes: t.actualMinutes,
      })
      .from(s.attendance)
      .innerJoin(t, eq(t.id, s.attendance.sessionId))
      .where(
        and(
          isNull(s.attendance.deletedAt),
          countedSession,
          gte(t.sessionDate, from),
          where.athleteIds ? inArray(s.attendance.athleteId, where.athleteIds) : undefined,
          where.squadId ? eq(t.squadId, where.squadId) : undefined,
          where.squadIds ? inArray(t.squadId, where.squadIds) : undefined,
        ),
      )
      .orderBy(asc(t.sessionDate));
  }

  private sessionLoads(squadIds: string[], from: string) {
    const t = s.trainingSessions;
    return this.db
      .select({
        squadId: t.squadId,
        sessionDate: t.sessionDate,
        load: t.load,
        actualMinutes: t.actualMinutes,
      })
      .from(t)
      .where(and(inArray(t.squadId, squadIds), countedSession, gte(t.sessionDate, from)))
      .orderBy(asc(t.sessionDate));
  }

  /** Thresholds of the `absence` alert rule; null when the rule is switched off. */
  private async absenceRule(): Promise<AbsenceRuleParams | null> {
    const [r] = await this.db
      .select({ params: s.alertRules.params, enabled: s.alertRules.enabled })
      .from(s.alertRules)
      .where(eq(s.alertRules.type, 'absence'));
    if (!r?.enabled) return null;
    const { streak, rate4wMin } = r.params as Record<string, unknown>;
    return typeof streak === 'number' && typeof rate4wMin === 'number' ? { streak, rate4wMin } : null;
  }

  /** The season starts on config `gamification.season_start` (month-day), the same season as leaderboards. */
  private async seasonStart(today: string): Promise<string> {
    const md = await this.config.get<string>('gamification.season_start');
    const thisYear = `${today.slice(0, 4)}-${md}`;
    return thisYear <= today ? thisYear : `${Number(today.slice(0, 4)) - 1}-${md}`;
  }
}

const minDate = (a: string, b: string) => (a < b ? a : b);

function rate(marks: { status: AttendanceStatus }[]): number | null {
  return summarizeAttendance(marks.map((m) => ({ ...m, sessionDate: '' }))).rate;
}
