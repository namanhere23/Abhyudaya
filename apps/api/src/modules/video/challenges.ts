import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import {
  challengeCandidates,
  comparePushUpSets,
  comparisonRules,
  setEvidence,
  type CueId,
  type ChallengeDetails,
  type ChallengeBoard,
} from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import { ConflictError, ForbiddenError, NotFoundError, RuleViolationError } from '../../lib/errors';
import type { AuthUser } from '../../policy/types';
import type { Services } from '../../types';
import { pickChallenge } from './challenge-picker';

const exp = s.pushUpExperiments,
  analysis = s.videoAnalyses,
  video = s.videoAssets;
const unavailable = () =>
  new RuleViolationError(
    'breakthrough_evidence',
    'Record or reanalyse a side-view push-up set for this challenge.',
  );
export class BreakthroughService {
  constructor(private readonly services: Pick<Services, 'db' | 'env' | 'policy' | 'consent' | 'config'>) {}
  private async access(user: AuthUser, id: string, cap: 'video.view' | 'video.capture' | 'portal.view') {
    await this.services.policy.assertAthlete(user, cap, id);
    await this.services.consent.gate(id, 'video');
  }
  private async readSet(db: DbOrTx, id: string, athleteId: string) {
    const [row] = await db
      .select({
        outputs: analysis.outputs,
        videoId: video.id,
        createdAt: video.createdAt,
        digest: s.files.sha256,
      })
      .from(analysis)
      .innerJoin(video, eq(video.id, analysis.videoId))
      .leftJoin(s.files, eq(s.files.id, video.fileId))
      .where(
        and(
          eq(analysis.id, id),
          eq(video.athleteId, athleteId),
          eq(video.testCode, 'PUSH_UPS'),
          isNull(video.deletedAt),
        ),
      );
    if (!row) throw new NotFoundError('Push-up analysis');
    const data = setEvidence.safeParse(row.outputs.breakthrough);
    if (!data.success) throw unavailable();
    return { ...row, evidence: data.data };
  }
  async assertReplay(user: AuthUser, id: string, experiment: string, videoId: string, portal: boolean) {
    await this.access(user, id, portal ? 'portal.view' : 'video.view');
    const [row] = await this.services.db
      .select({ videoId: analysis.videoId, details: exp.details })
      .from(exp)
      .innerJoin(analysis, eq(exp.baselineId, analysis.id))
      .where(
        and(eq(exp.athleteId, id), eq(exp.id, experiment), inArray(exp.state, ['approved', 'evaluated'])),
      );
    if (
      !row?.details.trials.length ||
      (row.videoId !== videoId && !row.details.trials.some((t) => t.videoId === videoId))
    )
      throw new NotFoundError('Replay');
  }
  async board(user: AuthUser, id: string, portal = false): Promise<ChallengeBoard> {
    await this.access(user, id, portal ? 'portal.view' : 'video.view');
    const db = this.services.db;
    const rows = await db
      .select({
        experiment: exp,
        videoId: analysis.videoId,
        fps: analysis.frameRate,
        modelVersion: analysis.modelVersion,
      })
      .from(exp)
      .innerJoin(analysis, eq(analysis.id, exp.baselineId))
      .where(and(eq(exp.athleteId, id), portal ? inArray(exp.state, ['approved', 'evaluated']) : undefined))
      .orderBy(desc(exp.createdAt))
      .limit(50);
    const recordings = portal
      ? []
      : await db
          .select({
            analysisId: analysis.id,
            videoId: video.id,
            createdAt: video.createdAt,
            hasFile: sql<boolean>`${video.fileId} is not null`,
            attempts: sql<number>`jsonb_array_length(${analysis.outputs}->'reps')`,
          })
          .from(analysis)
          .innerJoin(video, eq(video.id, analysis.videoId))
          .where(
            and(
              eq(video.athleteId, id),
              eq(video.testCode, 'PUSH_UPS'),
              isNull(video.deletedAt),
              sql`${analysis.outputs} ? 'breakthrough'`,
            ),
          )
          .orderBy(desc(video.createdAt), desc(analysis.createdAt))
          .limit(100);
    return {
      poseModel: await this.services.config.get<ChallengeBoard['poseModel']>('video.pose_model'),
      recordings: recordings.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      challenges: rows.map(({ experiment: e, videoId, fps, modelVersion }) => ({
        ...e.details,
        id: e.id,
        videoId: videoId!,
        fps,
        modelVersion,
        baselineId: e.baselineId,
        state: e.state,
        createdAt: e.createdAt.toISOString(),
        approvedAt: e.approvedAt?.toISOString() ?? null,
      })),
    };
  }
  async propose(user: AuthUser, id: string, baselineId: string) {
    await this.access(user, id, 'video.capture');
    const db = this.services.db;
    const base = await this.readSet(db, baselineId, id);
    const existing = await db.select({ id: exp.id }).from(exp).where(eq(exp.baselineId, baselineId));
    if (existing[0]) return existing[0];
    const rules = comparisonRules.parse(await this.services.config.get('video.breakthrough_comparison'));
    const options = challengeCandidates(base.evidence, rules);
    if (!options.length) throw unavailable();
    const history = await db
      .select({ details: exp.details })
      .from(exp)
      .where(and(eq(exp.athleteId, id), eq(exp.state, 'evaluated')))
      .orderBy(desc(exp.updatedAt))
      .limit(8);
    const previous = await db
      .select({ outputs: analysis.outputs })
      .from(analysis)
      .innerJoin(video, eq(analysis.videoId, video.id))
      .where(
        and(
          eq(video.athleteId, id),
          eq(video.testCode, 'PUSH_UPS'),
          eq(video.resultId, analysis.resultId),
          isNull(video.deletedAt),
          lt(video.createdAt, base.createdAt),
        ),
      )
      .orderBy(desc(video.createdAt))
      .limit(3);
    const pick = await pickChallenge(
      this.services.env,
      options.map((o) => ({ ...o, reps: o.reps.slice(0, 24) })),
      history.flatMap((h) =>
        h.details.trials.slice(-1).map(({ tried, comparison: c }) => ({
          cue: h.details.selected,
          tried,
          outcome: c.outcome,
          matched: c.matched,
          before: c.before,
          after: c.after,
        })),
      ),
      previous.flatMap((r) => {
        const p = setEvidence.safeParse(r.outputs.breakthrough);
        return p.success
          ? [challengeCandidates(p.data, rules).map((o) => ({ cue: o.cue, count: o.reps.length }))]
          : [];
      }),
    );
    const details: ChallengeDetails = { library: 1, ...pick, options, rules, selected: null, trials: [] };
    await this.access(user, id, 'video.capture');
    await db
      .insert(exp)
      .values({ athleteId: id, baselineId, state: 'proposed', details })
      .onConflictDoNothing({ target: exp.baselineId });
    const [saved] = await db.select({ id: exp.id }).from(exp).where(eq(exp.baselineId, baselineId));
    return saved!;
  }
  async decide(user: AuthUser, id: string, experiment: string, cue: CueId | null) {
    await this.access(user, id, 'video.capture');
    if (user.role !== 'coach') throw new ForbiddenError('Coach approval is required.');
    return this.services.db.transaction(async (tx) => {
      const [e] = await tx
        .select()
        .from(exp)
        .where(and(eq(exp.athleteId, id), eq(exp.id, experiment)))
        .for('update');
      if (!e) throw new NotFoundError('Challenge');
      if (e.state !== 'proposed') {
        if ((e.state === 'approved' || e.state === 'dismissed') && e.details.selected === cue)
          return { id: e.id };
        throw new ConflictError('Challenge has already been reviewed');
      }
      if (cue && !e.details.options.some((o) => o.cue === cue)) throw unavailable();
      await tx
        .update(exp)
        .set({
          state: cue ? 'approved' : 'dismissed',
          details: { ...e.details, selected: cue },
          approvedAt: new Date(),
          approvedBy: user.userId,
          updatedAt: new Date(),
        })
        .where(eq(exp.id, e.id));
      return { id: e.id };
    });
  }
  async evaluate(user: AuthUser, id: string, experiment: string, followup: string, tried: boolean) {
    await this.access(user, id, 'video.capture');
    return this.services.db.transaction(async (tx) => {
      const [e] = await tx
        .select()
        .from(exp)
        .where(and(eq(exp.athleteId, id), eq(exp.id, experiment)))
        .for('update');
      if (!e) throw new NotFoundError('Challenge');
      const prior = e.details.trials.find((t) => t.analysisId === followup);
      if (prior) {
        if (prior.tried !== tried) throw new ConflictError('Attempt already recorded');
        return { id: e.id };
      }
      if (e.state !== 'approved' || !e.details.selected || !e.approvedAt)
        throw new ConflictError('An approved challenge is required');
      const a = await this.readSet(tx, e.baselineId, id),
        b = await this.readSet(tx, followup, id);
      if (a.videoId === b.videoId || (a.digest && a.digest === b.digest) || b.createdAt <= e.approvedAt)
        throw new RuleViolationError('breakthrough_followup', 'Record a new set after approval.');
      const comparison = comparePushUpSets(a.evidence, b.evidence, e.details.selected, e.details.rules);
      const trial = { analysisId: followup, videoId: b.videoId, tried, fps: b.evidence.fps, comparison };
      await tx
        .update(exp)
        .set({
          state: comparison.outcome === 'inconclusive' ? 'approved' : 'evaluated',
          updatedAt: new Date(),
          details: { ...e.details, trials: [...e.details.trials, trial] },
        })
        .where(eq(exp.id, e.id));
      return { id: e.id };
    });
  }
}
