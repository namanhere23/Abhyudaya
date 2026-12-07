import { and, asc, desc, eq, gte, isNull, ne, notInArray, sql } from 'drizzle-orm';
import { ageInYears, istToday, type CaseState, type StatusThresholds } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { NotFoundError } from '../../lib/errors';
import { maskFields } from '../../policy/masking';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { AnalyticsService } from '../analytics/service';
import type { GoalsService } from '../goals/service';
import type { QrService } from '../registry/qr';
import type { TrainingSummaries } from '../training/summaries';

const CLOSED_CASE_STATES: CaseState[] = ['resolved', 'dismissed'];

/**
 * The athlete dashboard in one call (PRD S5): identity header, status, the four metrics, latest results,
 * trajectory, gaps and focus areas, competitions, training load and attendance, open cases, goals and the
 * gamification summary. Each block is present only when the caller holds its capability; a block the
 * caller may not see is null, never an error, so one screen serves every role.
 */
export class AthleteInsightsService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly deps: {
      analytics: AnalyticsService;
      training: TrainingSummaries;
      goals: GoalsService;
      qr: QrService;
    },
    private readonly now: () => Date = () => new Date(),
  ) {}

  async dashboard(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, 'athletes.view', athleteId);
    const can = async (cap: string) => (await this.policy.ruleFor(user.role, cap)) !== undefined;
    const [canAnalytics, canTraining, canGoals, canCases, canGamification] = await Promise.all([
      can('analytics.view'),
      can('training.view'),
      can('goals.view'),
      can('cases.manage'),
      can('gamification.view'),
    ]);
    const [header, analytics, training, goals, competitions] = await Promise.all([
      this.header(user, athleteId),
      canAnalytics ? this.deps.analytics.overview(user, athleteId) : null,
      canTraining ? this.deps.training.athlete(user, athleteId) : null,
      canGoals ? this.deps.goals.list(user, athleteId) : null,
      this.competitions(athleteId),
    ]);
    const thresholds = await this.config.get<StatusThresholds>('analytics.status.thresholds');
    return {
      header,
      status: analytics?.status
        ? {
            status: analytics.status.status,
            reason: analytics.status.reasons[0] ?? null,
            cycleEnd: analytics.status.cycleEnd,
          }
        : null,
      analytics,
      // Composite progress per cycle against the bands the status rules use (0 = as expected).
      trajectory: analytics
        ? {
            points: analytics.statusHistory.map((h) => ({
              cycleEnd: h.cycleEnd,
              c: h.compositeC,
              status: h.status,
            })),
            expected: { watchBelow: thresholds.watchHigh, stalledBelow: thresholds.stalledC },
          }
        : null,
      training,
      goals: goals && {
        active: goals.goals.filter((g) => g.status === 'active').length,
        proposed: goals.goals.filter((g) => g.status === 'proposed').length,
        next: goals.timeline.find((t) => !t.reached) ?? null,
      },
      competitions,
      cases: canCases ? await this.cases(athleteId) : null,
      gamification: canGamification ? await this.gamification(athleteId) : null,
    };
  }

  private async header(user: AuthUser, athleteId: string) {
    const [row] = await this.db
      .select({
        a: s.athletes,
        institutionName: s.institutions.name,
        institutionNameHi: s.institutions.nameHi,
        sportName: s.sports.name,
        sportNameHi: s.sports.nameHi,
      })
      .from(s.athletes)
      .leftJoin(s.institutions, eq(s.institutions.id, s.athletes.primaryInstitutionId))
      .leftJoin(s.sports, eq(s.sports.id, s.athletes.primarySportId))
      .where(eq(s.athletes.id, athleteId));
    if (!row) throw new NotFoundError('Athlete');
    const a = row.a;
    const today = istToday(this.now());
    // The head coach of the athlete's primary active squad.
    const [coach] = await this.db
      .select({
        id: s.coaches.id,
        humanId: s.coaches.humanId,
        nameEn: s.coaches.nameEn,
        nameHi: s.coaches.nameHi,
        squadId: s.squads.id,
        squadName: s.squads.name,
      })
      .from(s.enrolments)
      .innerJoin(s.squads, eq(s.squads.id, s.enrolments.squadId))
      .innerJoin(s.squadCoaches, eq(s.squadCoaches.squadId, s.squads.id))
      .innerJoin(s.coaches, eq(s.coaches.id, s.squadCoaches.coachId))
      .where(
        and(
          eq(s.enrolments.athleteId, athleteId),
          eq(s.enrolments.status, 'active'),
          isNull(s.enrolments.deletedAt),
          isNull(s.squadCoaches.deletedAt),
          sql`(${s.squadCoaches.validTo} is null or ${s.squadCoaches.validTo} >= ${today})`,
        ),
      )
      .orderBy(desc(s.enrolments.isPrimary), asc(s.squadCoaches.role))
      .limit(1);
    const selfAccess = user.role === 'athlete' || user.role === 'guardian';
    return maskFields(
      this.policy,
      user,
      'athlete',
      {
        id: a.id,
        humanId: a.humanId,
        nameEn: a.nameEn,
        nameHi: a.nameHi,
        sex: a.sex,
        dateOfBirth: a.dateOfBirth,
        age: ageInYears(a.dateOfBirth, today),
        photoUrl: a.photoUrl,
        paraClassification: a.paraClassification,
        consentStatus: a.consentStatus,
        sportName: row.sportName,
        sportNameHi: row.sportNameHi,
        institutionId: a.primaryInstitutionId,
        institutionName: row.institutionName,
        institutionNameHi: row.institutionNameHi,
        coach: coach
          ? { id: coach.id, humanId: coach.humanId, nameEn: coach.nameEn, nameHi: coach.nameHi }
          : null,
        squad: coach ? { id: coach.squadId, name: coach.squadName } : null,
        qrPayload: this.deps.qr.payload(a.humanId),
      },
      { selfAccess },
    );
  }

  /** Latest competition results, best first within each competition (filled once P12 lands). */
  private async competitions(athleteId: string) {
    const cr = s.competitionResults;
    const rows = await this.db
      .select({
        id: cr.id,
        competitionId: s.competitions.id,
        competitionName: s.competitions.name,
        competitionNameHi: s.competitions.nameHi,
        level: s.competitions.level,
        startOn: s.competitions.startOn,
        eventName: s.sportEvents.name,
        eventNameHi: s.sportEvents.nameHi,
        performance: cr.performance,
        unit: cr.unit,
        rank: cr.rank,
        medal: cr.medal,
        verification: cr.verification,
      })
      .from(cr)
      .innerJoin(s.competitions, eq(s.competitions.id, cr.competitionId))
      .innerJoin(s.sportEvents, eq(s.sportEvents.id, cr.eventId))
      .where(
        and(
          eq(cr.athleteId, athleteId),
          eq(cr.superseded, 0),
          ne(cr.verification, 'rejected'),
          isNull(cr.deletedAt),
        ),
      )
      .orderBy(desc(s.competitions.startOn))
      .limit(5);
    return rows;
  }

  private async cases(athleteId: string) {
    const rows = await this.db
      .select({
        id: s.cases.id,
        type: s.cases.type,
        severity: s.cases.severity,
        state: s.cases.state,
        deadlineAt: s.cases.deadlineAt,
      })
      .from(s.cases)
      .where(
        and(
          eq(s.cases.athleteId, athleteId),
          notInArray(s.cases.state, CLOSED_CASE_STATES),
          isNull(s.cases.deletedAt),
        ),
      )
      .orderBy(asc(s.cases.deadlineAt))
      .limit(10);
    return { open: rows.length, items: rows.map((r) => ({ ...r, deadlineAt: r.deadlineAt.toISOString() })) };
  }

  private async gamification(athleteId: string) {
    const since = new Date(this.now().getTime() - 365 * 86_400_000);
    const [awards, records] = await Promise.all([
      this.db
        .select({ badgeCode: s.awards.badgeCode, awardedAt: s.awards.awardedAt })
        .from(s.awards)
        .where(
          and(
            eq(s.awards.subjectType, 'athlete'),
            eq(s.awards.subjectId, athleteId),
            isNull(s.awards.deletedAt),
            gte(s.awards.awardedAt, since),
          ),
        )
        .orderBy(desc(s.awards.awardedAt))
        .limit(5),
      this.db
        .select({ testCode: s.personalRecords.testCode })
        .from(s.personalRecords)
        .where(
          and(
            eq(s.personalRecords.athleteId, athleteId),
            eq(s.personalRecords.isCurrent, true),
            isNull(s.personalRecords.deletedAt),
          ),
        ),
    ]);
    return {
      recentAwards: awards.map((a) => ({ badgeCode: a.badgeCode, awardedAt: a.awardedAt.toISOString() })),
      personalRecords: records.length,
    };
  }
}
