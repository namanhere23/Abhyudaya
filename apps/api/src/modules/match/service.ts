import { and, desc, eq, inArray, lt, or, sql, type SQL } from 'drizzle-orm';
import {
  addDays,
  analyseMatch,
  calibrateCourt,
  courtDefinitions,
  isoDate,
  istToday,
  matchDetection,
  matchFindings,
  MatchAnalysisError,
  matchSettings,
  type CourtDefinition,
  type MatchObservations,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { AppError, ForbiddenError, NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import { FeatureFlags } from '../config/flags';
import type { ConsentService } from '../registry/consent';
import type { MatchCoach } from './insights';
import type { MatchCreateInput, ParticipantInput } from './schemas';

type Row = typeof s.matchAnalyses.$inferSelect;
type Setup = Awaited<ReturnType<MatchService['setup']>>;

/**
 * Match analysis from one fixed camera (P25). The browser finds the players and the ball in a video that
 * never leaves the device and sends what it saw; the server places the court from the coach's clicks and
 * recomputes the whole analysis with the same core functions, so the stored numbers are its own.
 *
 * Privacy: a tracked player is anonymous (P1, P2 …) unless the coach links an athlete, which needs scope over
 * the athlete and their video consent. A draft is seen only by its maker; once confirmed, anyone whose video
 * scope covers a linked athlete sees it, with the names of the athletes in their own scope. Analyses go at
 * their retention date, or as soon as a linked athlete's video consent lapses.
 */
export class MatchService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly consent: ConsentService,
    private readonly coach: MatchCoach,
  ) {}

  async setup() {
    const [courts, detection, settings, poseModel, retention, pilot] = await Promise.all([
      this.config.get('video.match_courts'),
      this.config.get('video.match_detection'),
      this.config.get('video.match_analysis'),
      this.config.get<{ modelUrl: string; wasmUrl: string; version: string }>('video.pose_model'),
      this.config.get<{ serverDays: number }>('video.retention'),
      this.config.get<unknown>('video.match_pilot'),
    ]);
    const parsed = {
      courts: courtDefinitions.safeParse(courts),
      detection: matchDetection.safeParse(detection),
      settings: matchSettings.safeParse(settings),
    };
    for (const [name, r] of Object.entries(parsed))
      if (!r.success)
        throw new AppError(500, 'match-config', 'Match analysis is misconfigured', `video.match_${name}`);
    if (typeof pilot !== 'boolean')
      throw new AppError(500, 'match-config', 'Match analysis is misconfigured', 'video.match_pilot');
    return {
      courts: parsed.courts.data!,
      detection: parsed.detection.data!,
      settings: parsed.settings.data!,
      poseModel,
      retentionDays: retention.serverDays,
      insights: this.coach.available,
      pilot,
    };
  }

  /* ------------------------------------ writes ------------------------------------ */

  async create(user: AuthUser, input: MatchCreateInput) {
    const setup = await this.setup();
    const court = this.court(setup, input.courtCode);
    const observations = await this.label(user, input.observations, input.participants);
    const { calibration, analysis } = this.compute(setup, court, input.clicks, observations);
    const linked = new Map(input.participants.map((p) => [p.playerKey, p]));
    const id = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(s.matchAnalyses)
        .values({
          sportCode: court.sport,
          courtCode: input.courtCode,
          title: input.title,
          recordedOn: input.recordedOn ?? null,
          frameRate: observations.fps,
          durationMs: Math.round((observations.frameCount / observations.fps) * 1000),
          width: observations.width,
          height: observations.height,
          modelVersion: observations.modelVersion,
          calibration: { courtCode: input.courtCode, clicks: input.clicks, result: calibration },
          observations,
          outputs: analysis,
          confidence: analysis.confidence,
          createdBy: user.userId,
          retentionUntil: isoDate(addDays(istToday(), setup.retentionDays)),
        })
        .returning({ id: s.matchAnalyses.id });
      await tx.insert(s.matchParticipants).values(
        observations.players.map((p) => ({
          analysisId: row!.id,
          playerKey: p.key,
          team: p.team,
          handedness: p.hand,
          athleteId: linked.get(p.key)?.athleteId ?? null,
          consentCheckedAt: linked.get(p.key)?.athleteId ? new Date() : null,
        })),
      );
      return row!.id;
    });
    return this.detail(user, id);
  }

  /** Links or unlinks athletes and sets handedness, then recomputes (handedness decides forehand and backhand). */
  async relabel(user: AuthUser, id: string, participants: ParticipantInput[]) {
    const row = await this.own(user, id);
    if (row.status === 'confirmed')
      throw new RuleViolationError('confirmed', 'A confirmed analysis can no longer be changed');
    const setup = await this.setup();
    const court = this.court(setup, row.courtCode);
    const observations = await this.label(user, row.observations, participants);
    const { calibration, analysis } = this.compute(setup, court, row.calibration.clicks, observations);
    const linked = new Map(participants.map((p) => [p.playerKey, p]));
    await this.db.transaction(async (tx) => {
      await tx
        .update(s.matchAnalyses)
        .set({
          observations,
          calibration: { ...row.calibration, result: calibration },
          outputs: analysis,
          confidence: analysis.confidence,
          revision: row.revision + 1,
          insights: {},
        })
        .where(eq(s.matchAnalyses.id, id));
      for (const p of observations.players) {
        const athleteId = linked.get(p.key)?.athleteId ?? null;
        await tx
          .update(s.matchParticipants)
          .set({ handedness: p.hand, athleteId, consentCheckedAt: athleteId ? new Date() : null })
          .where(and(eq(s.matchParticipants.analysisId, id), eq(s.matchParticipants.playerKey, p.key)));
      }
    });
    return this.detail(user, id);
  }

  async confirm(user: AuthUser, id: string) {
    const row = await this.own(user, id);
    if (row.status !== 'confirmed')
      await this.db
        .update(s.matchAnalyses)
        .set({ status: 'confirmed', confirmedBy: user.userId, confirmedAt: new Date() })
        .where(eq(s.matchAnalyses.id, id));
    return this.detail(user, id);
  }

  async remove(user: AuthUser, id: string) {
    await this.own(user, id);
    await this.db.delete(s.matchAnalyses).where(eq(s.matchAnalyses.id, id));
  }

  /* ------------------------------------ reads ------------------------------------- */

  async list(user: AuthUser) {
    const rows = await this.db
      .select({
        id: s.matchAnalyses.id,
        title: s.matchAnalyses.title,
        sportCode: s.matchAnalyses.sportCode,
        courtCode: s.matchAnalyses.courtCode,
        recordedOn: s.matchAnalyses.recordedOn,
        durationMs: s.matchAnalyses.durationMs,
        status: s.matchAnalyses.status,
        confidence: s.matchAnalyses.confidence,
        createdBy: s.matchAnalyses.createdBy,
        createdAt: s.matchAnalyses.createdAt,
      })
      .from(s.matchAnalyses)
      .where(await this.visible(user))
      .orderBy(desc(s.matchAnalyses.createdAt))
      .limit(200);
    const people = await this.people(
      user,
      rows.map((r) => r.id),
    );
    return rows.map((r) => {
      const players = people.filter((p) => p.analysisId === r.id);
      return {
        id: r.id,
        title: r.title,
        sportCode: r.sportCode,
        courtCode: r.courtCode,
        recordedOn: r.recordedOn,
        durationS: r.durationMs / 1000,
        status: r.status,
        confidence: r.confidence,
        players: players.length,
        athletes: players.flatMap((p) => (p.athlete ? [p.athlete] : [])),
        mine: r.createdBy === user.userId,
        createdAt: r.createdAt.toISOString(),
      };
    });
  }

  async detail(user: AuthUser, id: string) {
    const row = await this.read(user, id);
    const setup = await this.setup();
    const players = await this.people(user, [id]);
    return {
      id: row.id,
      title: row.title,
      sportCode: row.sportCode,
      courtCode: row.courtCode,
      recordedOn: row.recordedOn,
      status: row.status,
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      retentionUntil: row.retentionUntil,
      mine: row.createdBy === user.userId,
      modelVersion: row.modelVersion,
      width: row.width,
      height: row.height,
      court: (setup.courts[row.courtCode] ?? null) as Record<string, unknown> | null,
      clicks: row.calibration.clicks as Record<string, [number, number]>,
      analysis: row.outputs as unknown as Record<string, unknown>,
      participants: players.map(({ analysisId: _, ...p }) => p),
      findings: matchFindings(row.outputs, setup.settings.findings),
    };
  }

  async insights(user: AuthUser, id: string, lang: 'en' | 'hi') {
    const row = await this.read(user, id);
    const { settings } = await this.setup();
    return this.coach.read(row, lang, matchFindings(row.outputs, settings.findings));
  }

  /* ----------------------------------- retention ---------------------------------- */

  /** Analyses past their retention date, and every analysis with a linked athlete whose video consent lapsed. */
  async purge(now = new Date()) {
    const today = istToday(now);
    const covered = await this.consent.capturePredicate('video');
    const expired = await this.db
      .select({ id: s.matchAnalyses.id })
      .from(s.matchAnalyses)
      .where(lt(s.matchAnalyses.retentionUntil, today));
    const linked = await this.db
      .select({ id: s.matchParticipants.analysisId, purposes: s.athletes.consentPurposes })
      .from(s.matchParticipants)
      .innerJoin(s.athletes, eq(s.athletes.id, s.matchParticipants.athleteId));
    const due = new Set([
      ...expired.map((r) => r.id),
      ...linked.filter((r) => !covered(r.purposes)).map((r) => r.id),
    ]);
    if (due.size) await this.db.delete(s.matchAnalyses).where(inArray(s.matchAnalyses.id, [...due]));
    return { purged: due.size };
  }

  /* ------------------------------------ helpers ----------------------------------- */

  private court(setup: Setup, code: string): CourtDefinition {
    const court = setup.courts[code];
    if (!court)
      throw new RuleViolationError('unknown_court', `No court called ${code} is set up for match analysis`, [
        { path: 'courtCode', message: `One of ${Object.keys(setup.courts).join(', ')}` },
      ]);
    return court;
  }

  private compute(
    setup: Setup,
    court: CourtDefinition,
    clicks: Record<string, readonly [number, number]>,
    observations: MatchObservations,
  ) {
    try {
      const calibration = calibrateCourt(court, clicks, observations, setup.settings);
      return { calibration, analysis: analyseMatch(observations, court, calibration, setup.settings) };
    } catch (e) {
      if (e instanceof MatchAnalysisError) throw new RuleViolationError(e.code, e.message);
      throw e;
    }
  }

  /**
   * Applies the coach's labels to the tracked players. Every linked athlete must be in the coach's capture
   * scope, have video consent and be at an institution where video measurement is switched on.
   */
  private async label(user: AuthUser, observations: MatchObservations, participants: ParticipantInput[]) {
    const keys = new Set(observations.players.map((p) => p.key));
    const seenKeys = new Set<string>();
    const seenAthletes = new Set<string>();
    for (const p of participants) {
      if (!keys.has(p.playerKey))
        throw new RuleViolationError('unknown_player', `No tracked player ${p.playerKey} in this analysis`);
      if (seenKeys.has(p.playerKey))
        throw new RuleViolationError('duplicate_player', `${p.playerKey} is labelled twice`);
      seenKeys.add(p.playerKey);
      if (!p.athleteId) continue;
      if (seenAthletes.has(p.athleteId))
        throw new RuleViolationError('duplicate_athlete', 'One athlete is linked to two tracked players');
      seenAthletes.add(p.athleteId);
    }
    const flags = new FeatureFlags(this.db, this.config);
    if (!seenAthletes.size && !(await flags.enabled('video_measurement', null)))
      throw new RuleViolationError('feature_off', 'Video measurement is not switched on');
    for (const athleteId of seenAthletes) {
      await this.policy.assertAthlete(user, 'video.capture', athleteId);
      await this.consent.gate(athleteId, 'video');
      const [place] = await this.db
        .select({ institutionId: s.athletes.primaryInstitutionId })
        .from(s.athletes)
        .where(eq(s.athletes.id, athleteId));
      if (!(await flags.enabled('video_measurement', place?.institutionId ?? null)))
        throw new RuleViolationError(
          'feature_off',
          'Video measurement is not switched on at this institution',
        );
    }
    const hands = new Map(participants.map((p) => [p.playerKey, p.handedness]));
    return {
      ...observations,
      players: observations.players.map((p) => ({ ...p, hand: hands.get(p.key) ?? p.hand })),
    };
  }

  /** The maker sees every analysis of theirs; others see confirmed ones that link an athlete in their scope. */
  private async visible(user: AuthUser): Promise<SQL> {
    const mine = eq(s.matchAnalyses.createdBy, user.userId);
    const filter = await this.policy.athleteFilter(user, 'video.view').catch((e: unknown) => {
      if (e instanceof ForbiddenError) return null;
      throw e;
    });
    if (!filter) return mine;
    const shared = sql`(${s.matchAnalyses.status} = 'confirmed' and exists (
      select 1 from ${s.matchParticipants}
      join ${s.athletes} on ${s.athletes.id} = ${s.matchParticipants.athleteId}
      where ${s.matchParticipants.analysisId} = ${s.matchAnalyses.id}
        and ${s.athletes.deletedAt} is null and ${filter}))`;
    return or(mine, shared)!;
  }

  private async read(user: AuthUser, id: string): Promise<Row> {
    const [row] = await this.db
      .select()
      .from(s.matchAnalyses)
      .where(and(eq(s.matchAnalyses.id, id), await this.visible(user)));
    if (!row) throw new NotFoundError('Match analysis');
    return row;
  }

  private async own(user: AuthUser, id: string): Promise<Row> {
    const row = await this.read(user, id);
    if (row.createdBy !== user.userId)
      throw new ForbiddenError('Only the person who made this analysis can change it');
    return row;
  }

  /** Players of these analyses; a linked athlete is named only to the maker or within the viewer's scope. */
  private async people(user: AuthUser, ids: string[]) {
    if (!ids.length) return [];
    const rows = await this.db
      .select({
        analysisId: s.matchParticipants.analysisId,
        playerKey: s.matchParticipants.playerKey,
        team: s.matchParticipants.team,
        handedness: s.matchParticipants.handedness,
        athleteId: s.matchParticipants.athleteId,
        createdBy: s.matchAnalyses.createdBy,
        name: s.athletes.nameEn,
        nameHi: s.athletes.nameHi,
        humanId: s.athletes.humanId,
      })
      .from(s.matchParticipants)
      .innerJoin(s.matchAnalyses, eq(s.matchAnalyses.id, s.matchParticipants.analysisId))
      .leftJoin(s.athletes, eq(s.athletes.id, s.matchParticipants.athleteId))
      .where(inArray(s.matchParticipants.analysisId, ids))
      .orderBy(s.matchParticipants.playerKey);
    const linkedIds = [...new Set(rows.flatMap((r) => (r.athleteId ? [r.athleteId] : [])))];
    const inScope = new Set<string>();
    const filter =
      linkedIds.length &&
      (await this.policy.athleteFilter(user, 'video.view').catch((e: unknown) => {
        if (e instanceof ForbiddenError) return null;
        throw e;
      }));
    if (filter)
      for (const r of await this.db
        .select({ id: s.athletes.id })
        .from(s.athletes)
        .where(and(inArray(s.athletes.id, linkedIds), filter)))
        inScope.add(r.id);
    return rows
      .sort((a, b) => Number(a.playerKey.slice(1)) - Number(b.playerKey.slice(1)))
      .map((r) => {
        const named = !!r.athleteId && (r.createdBy === user.userId || inScope.has(r.athleteId));
        return {
          analysisId: r.analysisId,
          playerKey: r.playerKey,
          team: r.team,
          handedness: r.handedness,
          linked: !!r.athleteId,
          athlete:
            named && r.name && r.humanId
              ? { id: r.athleteId!, name: r.name, nameHi: r.nameHi, humanId: r.humanId }
              : null,
        };
      });
  }
}
