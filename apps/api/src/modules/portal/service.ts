import { and, asc, desc, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import { addDays, istToday, type ConsentPurpose } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { AthleteInsightsService } from '../athlete-insights/service';
import type { GoalsService } from '../goals/service';
import type { GamificationProfiles } from '../gamification/profile';
import type { NarrativeService } from '../narratives/service';
import type { NotificationService } from '../notifications/service';
import type { ConsentService } from '../registry/consent';

const VIEW = 'portal.view';

export interface PortalSettings {
  /** Institution types whose athletes fill in the daily wellness check-in (CoE athletes, PRD FR-ATH-01). */
  wellnessInstitutionTypes: string[];
  /** How far ahead upcoming tests and competitions are listed, and how many of each. */
  upcomingDays: number;
  upcomingLimit: number;
}

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

/**
 * The athlete and guardian portal (FR-ATH-01…03). Each block comes from the module that owns it; the
 * portal only picks what a data principal may see. Nothing here names another athlete: record holders
 * are shown only when the record is the athlete's own.
 */
export class PortalService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly deps: {
      insights: AthleteInsightsService;
      goals: GoalsService;
      gamification: GamificationProfiles;
      narratives: NarrativeService;
      consent: ConsentService;
      notifications: NotificationService;
    },
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** The athletes the signed-in athlete or guardian may open: themselves, or their linked children. */
  async mine(user: AuthUser) {
    await this.policy.require(user, VIEW);
    const scope = await this.policy.athleteFilter(user, VIEW);
    return this.db
      .select({
        id: s.athletes.id,
        humanId: s.athletes.humanId,
        nameEn: s.athletes.nameEn,
        nameHi: s.athletes.nameHi,
        institutionName: s.institutions.name,
        institutionNameHi: s.institutions.nameHi,
        consentPurposes: s.athletes.consentPurposes,
      })
      .from(s.athletes)
      .leftJoin(s.institutions, eq(s.institutions.id, s.athletes.primaryInstitutionId))
      .where(and(scope, isNull(s.athletes.deletedAt), eq(s.athletes.status, 'active')))
      .orderBy(asc(s.athletes.nameEn));
  }

  async view(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, VIEW, athleteId);
    const settings = await this.config.get<PortalSettings>('portal.settings');
    const [dash, goals, profile, insights, summaries, place] = await Promise.all([
      this.deps.insights.dashboard(user, athleteId),
      this.deps.goals.list(user, athleteId).catch(() => null),
      this.deps.gamification.profile(user, 'athlete', athleteId).catch(() => null),
      this.deps.gamification.insights(user, athleteId).catch(() => null),
      this.deps.narratives.forAthlete(user, athleteId),
      this.place(athleteId),
    ]);
    const today = istToday(this.now());
    const until = dateOnly(addDays(today, settings.upcomingDays));
    const [tests, competitions, wellness, contact, withdrawalEffectHours] = await Promise.all([
      this.upcomingTests(athleteId, place, today, until, settings.upcomingLimit),
      this.upcomingCompetitions(place, today, until, settings.upcomingLimit),
      this.wellness(athleteId, place, settings),
      this.contact(place.institutionId),
      this.config.get<number>('privacy.withdrawal_effect_hours'),
    ]);
    const h = dash.header;
    return {
      athlete: {
        id: h.id,
        humanId: h.humanId,
        nameEn: h.nameEn,
        nameHi: h.nameHi,
        age: h.age,
        sportName: h.sportName,
        sportNameHi: h.sportNameHi,
        institutionName: h.institutionName,
        institutionNameHi: h.institutionNameHi,
        coach: h.coach ? { nameEn: h.coach.nameEn, nameHi: h.coach.nameHi } : null,
        squad: h.squad?.name ?? null,
      },
      status: dash.status,
      metrics: dash.analytics?.metrics ?? [],
      tests: (dash.analytics?.tests ?? []).map((t) => ({
        testCode: t.testCode,
        nameEn: t.nameEn,
        nameHi: t.nameHi,
        unit: t.unit,
        decimals: t.decimals,
        value: t.value,
        percentile: t.percentile,
      })),
      goals: (goals?.goals ?? [])
        .filter((g) => g.status === 'active' || g.status === 'proposed')
        .map((g) => ({
          id: g.id,
          titleEn: g.titleEn,
          titleHi: g.titleHi,
          targetValue: g.targetValue,
          unit: g.unit,
          targetDate: g.targetDate,
          status: g.status,
          percent: g.progress.percent,
          onSchedule: g.progress.onSchedule,
          notes: g.notes,
        })),
      nextTarget: goals?.timeline.find((t) => !t.reached) ?? null,
      upcomingTests: tests,
      upcomingCompetitions: competitions,
      summaries: summaries.map((n) => ({
        lang: n.lang,
        text: n.text,
        period: n.period,
        generator: n.generator,
        approvedBy: n.approvedBy,
        approvedAt: n.approvedAt,
      })),
      gamification: profile && {
        level: profile.level,
        xp: profile.xp.total,
        badges: profile.badges
          .filter((b) => b.earned)
          .map((b) => ({
            code: b.code,
            icon: b.icon,
            tier: b.tier,
            nameEn: b.nameEn,
            nameHi: b.nameHi,
            lastAwardedAt: b.lastAwardedAt,
          })),
        personalRecords: profile.personalRecords.filter((p) => p.isCurrent),
        records: (insights?.tests ?? []).flatMap((t) =>
          t.records.map((r) => ({
            testCode: t.testCode,
            nameEn: t.nameEn,
            nameHi: t.nameHi,
            unit: t.unit,
            decimals: t.decimals,
            scopeLevel: r.scopeLevel,
            value: r.value,
            held: r.held,
            best: t.best.value,
            // Another athlete's record is shown without its holder (FR-ATH-01: no other athlete's name).
            holderName: r.held ? r.holderName : null,
          })),
        ),
      },
      wellness,
      withdrawalEffectHours,
      contact,
    };
  }

  /** Withdraws consent purposes from the portal: effective at once, with a confirmation message (FR-REG-08). */
  async withdraw(user: AuthUser, athleteId: string, purposes: ConsentPurpose[]) {
    await this.policy.assertAthlete(user, 'consent.manage', athleteId);
    return this.db.transaction(async (tx) => {
      const remaining = await this.deps.consent.withdraw(athleteId, purposes, tx);
      const [a] = await tx
        .select({
          nameEn: s.athletes.nameEn,
          nameHi: s.athletes.nameHi,
          inst: s.athletes.primaryInstitutionId,
        })
        .from(s.athletes)
        .where(eq(s.athletes.id, athleteId));
      const hours = await this.config.get<number>('privacy.withdrawal_effect_hours', tx);
      const params = (l: 'en' | 'hi') => ({
        athlete: l === 'hi' ? (a!.nameHi ?? a!.nameEn) : a!.nameEn,
        purposes: purposes.join(', '),
        hours,
      });
      await this.deps.notifications.notify(
        user.userId,
        'consent_withdrawn',
        params,
        { link: '/portal', institutionId: a!.inst },
        tx,
        this.now(),
      );
      // The institution head hears of it so staff stop that kind of capture (devices stop at next sync).
      const heads = a!.inst
        ? await tx
            .select({ userId: s.positions.holderUserId })
            .from(s.positions)
            .where(
              and(
                eq(s.positions.role, 'institution_head'),
                eq(s.positions.scopeId, a!.inst),
                eq(s.positions.isActive, true),
              ),
            )
        : [];
      for (const h of heads)
        if (h.userId)
          await this.deps.notifications.notify(
            h.userId,
            'consent_withdrawn_staff',
            params,
            { link: `/athletes/${athleteId}`, institutionId: a!.inst },
            tx,
            this.now(),
          );
      return { purposes: remaining };
    });
  }

  /* ----------------------------------- blocks ----------------------------------- */

  private async place(athleteId: string) {
    const [p] = await this.db
      .select({
        institutionId: s.athletes.primaryInstitutionId,
        institutionType: s.institutions.type,
        districtId: s.institutions.districtId,
        sportId: s.athletes.primarySportId,
      })
      .from(s.athletes)
      .leftJoin(s.institutions, eq(s.institutions.id, s.athletes.primaryInstitutionId))
      .where(eq(s.athletes.id, athleteId));
    const squads = await this.db
      .select({ id: s.enrolments.squadId })
      .from(s.enrolments)
      .where(
        and(
          eq(s.enrolments.athleteId, athleteId),
          eq(s.enrolments.status, 'active'),
          isNull(s.enrolments.deletedAt),
        ),
      );
    return { ...p!, squadIds: squads.map((q) => q.id).filter((id): id is string => !!id) };
  }

  private async upcomingTests(
    athleteId: string,
    place: { institutionId: string | null; squadIds: string[] },
    from: string,
    to: string,
    limit: number,
  ) {
    if (!place.institutionId) return [];
    const squad = place.squadIds.length
      ? or(isNull(s.assessmentEvents.squadId), inArray(s.assessmentEvents.squadId, place.squadIds))
      : isNull(s.assessmentEvents.squadId);
    return this.db
      .select({
        id: s.assessmentEvents.id,
        name: s.assessmentEvents.name,
        scheduledOn: s.assessmentEvents.scheduledOn,
        batteryNameEn: s.batteries.nameEn,
        batteryNameHi: s.batteries.nameHi,
      })
      .from(s.assessmentEvents)
      .leftJoin(s.batteries, eq(s.batteries.id, s.assessmentEvents.batteryId))
      .where(
        and(
          eq(s.assessmentEvents.institutionId, place.institutionId),
          eq(s.assessmentEvents.status, 'planned'),
          gte(s.assessmentEvents.scheduledOn, from),
          lte(s.assessmentEvents.scheduledOn, to),
          isNull(s.assessmentEvents.deletedAt),
          squad,
        ),
      )
      .orderBy(asc(s.assessmentEvents.scheduledOn))
      .limit(limit)
      .then((rows) => rows.map((r) => ({ ...r, athleteId })));
  }

  private async upcomingCompetitions(
    place: { sportId: string | null; districtId: string | null },
    from: string,
    to: string,
    limit: number,
  ) {
    if (!place.sportId) return [];
    return this.db
      .select({
        id: s.competitions.id,
        name: s.competitions.name,
        nameHi: s.competitions.nameHi,
        level: s.competitions.level,
        startOn: s.competitions.startOn,
        endOn: s.competitions.endOn,
        venue: s.competitions.venue,
      })
      .from(s.competitions)
      .where(
        and(
          eq(s.competitions.sportId, place.sportId),
          eq(s.competitions.status, 'approved'),
          gte(s.competitions.startOn, from),
          lte(s.competitions.startOn, to),
          isNull(s.competitions.deletedAt),
          place.districtId
            ? or(isNull(s.competitions.districtId), eq(s.competitions.districtId, place.districtId))
            : isNull(s.competitions.districtId),
        ),
      )
      .orderBy(asc(s.competitions.startOn))
      .limit(limit);
  }

  private async wellness(
    athleteId: string,
    place: { institutionType: string | null },
    settings: PortalSettings,
  ) {
    const enabled =
      !!place.institutionType && settings.wellnessInstitutionTypes.includes(place.institutionType);
    if (!enabled) return { enabled, lastCheckinOn: null };
    const [last] = await this.db
      .select({ on: s.wellnessCheckins.checkinDate })
      .from(s.wellnessCheckins)
      .where(and(eq(s.wellnessCheckins.athleteId, athleteId), isNull(s.wellnessCheckins.deletedAt)))
      .orderBy(desc(s.wellnessCheckins.checkinDate))
      .limit(1);
    return { enabled, lastCheckinOn: last?.on ?? null };
  }

  /** Who to contact at the institution: its address and the head's name and work phone. */
  private async contact(institutionId: string | null) {
    if (!institutionId) return null;
    const [inst] = await this.db
      .select({ name: s.institutions.name, nameHi: s.institutions.nameHi, address: s.institutions.address })
      .from(s.institutions)
      .where(eq(s.institutions.id, institutionId));
    const [head] = await this.db
      .select({
        title: s.positions.title,
        titleHi: s.positions.titleHi,
        name: s.users.displayName,
        nameHi: s.users.displayNameHi,
        phone: s.users.phone,
      })
      .from(s.positions)
      .innerJoin(s.users, eq(s.users.id, s.positions.holderUserId))
      .where(
        and(
          eq(s.positions.role, 'institution_head'),
          eq(s.positions.scopeId, institutionId),
          eq(s.positions.isActive, true),
        ),
      )
      .orderBy(asc(s.positions.title))
      .limit(1);
    return inst ? { ...inst, head: head ?? null } : null;
  }
}
