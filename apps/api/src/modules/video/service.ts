import { createHash } from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import {
  VideoAnalysisError,
  LiveRepSet,
  liveRepCriteria,
  type LiveRepInput,
  addDays,
  isoDate,
  istToday,
  measureFromSignal,
  assessPushUpAlignment,
  buildSetEvidence,
  alignmentSettings,
  uuidv7,
  type VideoKind,
  type VideoTestSetup,
} from '@khel/core';
import { schema as s, type Db, type Tx } from '@khel/db';
import type { FileStorage } from '../../adapters/storage';
import { ConflictError, NotFoundError, RuleViolationError } from '../../lib/errors';
import { readStoredFile, storeUpload, type Upload } from '../../lib/files';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { AssessmentService } from '../assessment/service';
import type { ConfigService } from '../config/service';
import { FeatureFlags } from '../config/flags';
import type { ConsentService } from '../registry/consent';
import type { PushUpCoach } from './coaching';

type VideoRow = typeof s.videoAssets.$inferSelect;
type AnalysisRow = typeof s.videoAnalyses.$inferSelect;

export interface VideoInput {
  testCode: string;
  frameRate: number;
  durationMs?: number;
  uploadReason?: 'verification' | 'sample' | 'review';
  upload?: Upload;
}

/**
 * Video measurement (VID, FR-VID-01…05). Pose estimation runs on the device or in the browser; the server
 * receives the pose signal, recomputes the measurement with the same core functions and keeps it as a
 * proposal until a person confirms it into a result. Capture needs video consent and a frame rate fit for
 * the analysis; the video itself is uploaded only when there is a reason, kept until its retention date and
 * purged early when consent is withdrawn. Every view of a video is audited by the routes.
 */
export class VideoService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly consent: ConsentService,
    private readonly assessment: AssessmentService,
    private readonly storage: FileStorage,
    private readonly coach: PushUpCoach,
  ) {}

  /** What the capture and review screens need: per-test analysis, frame-rate floors and the pose model. */
  async setup() {
    const [analysis, minFps, poseModel, retention, maxUploadMb, consentPurpose] = await Promise.all([
      this.config.get<Record<string, VideoTestSetup>>('video.analysis'),
      this.config.get<Record<VideoKind, number>>('video.min_fps'),
      this.config.get<{ modelUrl: string; wasmUrl: string; version: string }>('video.pose_model'),
      this.config.get<{ deviceDays: number; serverDays: number }>('video.retention'),
      this.config.get<number>('video.max_upload_mb'),
      this.consent.requiredPurpose('video'),
    ]);
    return { analysis, minFps, poseModel, retention, maxUploadMb, consentPurpose };
  }

  private async testSetup(testCode: string) {
    const setup = await this.setup();
    const test = setup.analysis[testCode];
    if (!test)
      throw new RuleViolationError('not_video_test', `${testCode} is not measured from video`, [
        { path: 'testCode', message: `One of ${Object.keys(setup.analysis).join(', ')}` },
      ]);
    return { test, minFps: setup.minFps[test.kind], setup };
  }

  private async assertCapture(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, 'video.capture', athleteId);
    await this.consent.gate(athleteId, 'video');
    const [place] = await this.db
      .select({ institutionId: s.athletes.primaryInstitutionId })
      .from(s.athletes)
      .where(eq(s.athletes.id, athleteId));
    if (
      !(await new FeatureFlags(this.db, this.config).enabled(
        'video_measurement',
        place?.institutionId ?? null,
      ))
    )
      throw new RuleViolationError('feature_off', 'Video measurement is not switched on at this institution');
  }

  async create(user: AuthUser, athleteId: string, input: VideoInput) {
    await this.assertCapture(user, athleteId);
    const { test, minFps, setup } = await this.testSetup(input.testCode);
    if (input.frameRate < minFps)
      throw new RuleViolationError(
        'low_fps',
        `${test.kind} measurement needs video at ${minFps} fps or more; this one is ${input.frameRate} fps`,
        [{ path: 'frameRate', message: `At least ${minFps}` }],
      );
    if (input.upload && !input.uploadReason)
      throw new RuleViolationError('upload_reason', 'Say why the video is kept on the server', [
        { path: 'uploadReason', message: 'Required with an upload' },
      ]);
    return this.db.transaction(async (tx) => {
      const fileId = input.upload
        ? (
            await storeUpload(
              this.storage,
              user.userId,
              'video',
              input.upload,
              tx,
              setup.maxUploadMb * 1024 * 1024,
            )
          ).id
        : null;
      const [row] = await tx
        .insert(s.videoAssets)
        .values({
          athleteId,
          fileId,
          testCode: input.testCode,
          frameRate: input.frameRate,
          durationMs: input.durationMs ?? null,
          uploadReason: input.uploadReason ?? null,
          retentionUntil: isoDate(addDays(istToday(), setup.retention.serverDays)),
          consentCheckedAt: new Date(),
          createdBy: user.userId,
        })
        .returning();
      return this.videoView(row!);
    });
  }

  /** One atomic, retryable Stop action. The client session ID is the unique video asset ID. */
  async publishLive(user: AuthUser, athleteId: string, input: LiveRepInput) {
    await this.assertCapture(user, athleteId);
    const { test, minFps, setup } = await this.testSetup(input.testCode);
    const { confirmedOutlier, ...capture } = input;
    const digest = createHash('sha256').update(JSON.stringify(capture)).digest('hex');
    const set = new LiveRepSet(input.criteria);
    for (const [ms, angle] of input.samples) set.add(ms, angle);

    return this.db.transaction(async (tx) => {
      const [asset] = await tx
        .insert(s.videoAssets)
        .values({
          id: input.sessionId,
          athleteId,
          createdBy: user.userId,
          testCode: input.testCode,
          frameRate: set.frameRate,
          durationMs: set.durationMs,
          retentionUntil: isoDate(addDays(istToday(), setup.retention.serverDays)),
          consentCheckedAt: new Date(),
        })
        .onConflictDoNothing()
        .returning();
      if (!asset) {
        const [previous] = await tx
          .select({ resultId: s.videoAssets.resultId, outputs: s.videoAnalyses.outputs })
          .from(s.videoAssets)
          .innerJoin(s.videoAnalyses, eq(s.videoAnalyses.id, s.videoAssets.id))
          .where(
            and(
              eq(s.videoAssets.id, input.sessionId),
              eq(s.videoAssets.athleteId, athleteId),
              eq(s.videoAssets.createdBy, user.userId),
              isNull(s.videoAssets.deletedAt),
            ),
          );
        if (!previous?.resultId || previous.outputs.captureDigest !== digest)
          throw new ConflictError(
            'This session ID already belongs to a different capture',
            'session_conflict',
          );
        return { resultId: previous.resultId, value: Number(previous.outputs.value) };
      }
      const criteria = liveRepCriteria(test);
      if (
        !criteria ||
        criteria.joint !== input.criteria.joint ||
        criteria.low !== input.criteria.low ||
        criteria.high !== input.criteria.high ||
        criteria.minRepMs !== input.criteria.minRepMs
      )
        throw new RuleViolationError(
          'criteria_changed',
          'The measurement settings changed. Start a fresh set.',
        );
      if (set.frameRate < minFps)
        throw new RuleViolationError('low_fps', 'The measured frame rate is below the configured minimum');
      if (!set.analysis.reps.length)
        throw new RuleViolationError('no_rep_cycle', 'No complete movement cycle was detected');
      if (set.analysis.count !== input.count)
        throw new RuleViolationError('count_mismatch', 'The verified count differs from the confirmed count');
      await tx.insert(s.videoAnalyses).values({
        id: asset.id,
        athleteId,
        videoId: asset.id,
        kind: 'reps',
        modelVersion: input.modelVersion,
        frameRate: set.frameRate,
        confidence: set.confidence,
        outputs: { ...set.analysis, value: set.analysis.count, criteria, captureDigest: digest },
      });
      const result = await this.confirmInTransaction(
        user,
        asset,
        asset.id,
        {
          measuredOn: input.measuredOn,
          confirmedOutlier: confirmedOutlier ?? false,
        },
        tx,
      );
      return { resultId: result.resultId, value: set.analysis.count };
    });
  }

  async list(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, 'video.view', athleteId);
    const rows = await this.db
      .select()
      .from(s.videoAssets)
      .where(and(eq(s.videoAssets.athleteId, athleteId), isNull(s.videoAssets.deletedAt)))
      .orderBy(desc(s.videoAssets.createdAt));
    return rows.map((r) => this.videoView(r));
  }

  private async load(user: AuthUser, id: string, capability: 'video.view' | 'video.capture' | 'portal.view') {
    const [row] = await this.db
      .select()
      .from(s.videoAssets)
      .where(and(eq(s.videoAssets.id, id), isNull(s.videoAssets.deletedAt)));
    if (!row) throw new NotFoundError('Video');
    await this.policy.assertAthlete(user, capability, row.athleteId);
    return row;
  }

  async get(user: AuthUser, id: string) {
    const row = await this.load(user, id, 'video.view');
    const [analyses, annotations] = await Promise.all([
      this.db
        .select()
        .from(s.videoAnalyses)
        .where(eq(s.videoAnalyses.videoId, id))
        .orderBy(desc(s.videoAnalyses.createdAt)),
      this.db
        .select()
        .from(s.videoAnnotations)
        .where(eq(s.videoAnnotations.videoId, id))
        .orderBy(s.videoAnnotations.frame, s.videoAnnotations.createdAt),
    ]);
    return {
      ...this.videoView(row),
      analyses: analyses.map((a) => this.analysisView(a)),
      annotations: annotations.map((a) => ({
        id: a.id,
        frame: a.frame,
        kind: a.kind,
        data: a.data,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  }

  async file(user: AuthUser, id: string) {
    const row = await this.load(user, id, 'video.view');
    if (!row.fileId) throw new NotFoundError('Video file');
    return readStoredFile(this.storage, row.fileId, this.db);
  }

  async replayFile(user: AuthUser, id: string, athleteId: string, portal: boolean) {
    const row = await this.load(user, id, portal ? 'portal.view' : 'video.view');
    if (row.athleteId !== athleteId || !row.fileId || row.retentionUntil < istToday())
      throw new NotFoundError('Replay video');
    await this.consent.gate(athleteId, 'video');
    return readStoredFile(this.storage, row.fileId, this.db);
  }

  async coaching(user: AuthUser, videoId: string, analysisId: string, lang: 'en' | 'hi') {
    const video = await this.load(user, videoId, 'video.view');
    await this.consent.gate(video.athleteId, 'video');
    return this.coach.read(video, analysisId, lang);
  }

  /** Recomputes the measurement from the pose signal the device sent; never trusts a sent value. */
  async analyse(
    user: AuthUser,
    id: string,
    input: {
      signal: (number | null)[];
      hipOffsets?: (number | null)[];
      modelVersion: string;
      lines?: number[];
    },
  ) {
    const row = await this.load(user, id, 'video.capture');
    await this.consent.gate(row.athleteId, 'video');
    const { test, minFps } = await this.testSetup(row.testCode);
    let m;
    try {
      m = measureFromSignal(test, input.signal, { fps: row.frameRate, minFps, lines: input.lines });
    } catch (err) {
      if (err instanceof VideoAnalysisError) throw new RuleViolationError(err.code, err.message);
      throw err;
    }
    let alignment;
    let breakthrough;
    if (row.testCode === 'PUSH_UPS' && input.hipOffsets && 'reps' in m.outputs) {
      const settings = alignmentSettings.parse(await this.config.get('video.push_up_alignment'));
      alignment = assessPushUpAlignment(input.hipOffsets, m.outputs.reps, row.frameRate, settings);
      breakthrough = buildSetEvidence(m.outputs.reps, input.signal, input.hipOffsets, alignment, {
        model: input.modelVersion,
        fps: row.frameRate,
        alignment: settings,
        criteria: { low: test.low!, high: test.high!, minRepMs: test.minRepMs ?? 0, minFps },
      });
    }
    const [a] = await this.db
      .insert(s.videoAnalyses)
      .values({
        videoId: row.id,
        athleteId: row.athleteId,
        kind: m.kind,
        modelVersion: input.modelVersion,
        frameRate: row.frameRate,
        outputs: {
          value: m.value,
          ...m.outputs,
          ...(alignment && { alignment }),
          ...(breakthrough && { breakthrough }),
          lines: input.lines ?? test.lines ?? null,
          ...(row.testCode === 'PUSH_UPS' && {
            criteria: { low: test.low, high: test.high, minRepMs: test.minRepMs ?? 0 },
          }),
        },
        confidence: m.confidence,
      })
      .returning();
    return this.analysisView(a!);
  }

  /** A person accepts the measured value: it becomes an ordinary result with method `video` (FR-VID-05). */
  async confirm(
    user: AuthUser,
    videoId: string,
    analysisId: string,
    input: { measuredOn?: string; confirmedOutlier?: boolean },
  ) {
    const row = await this.load(user, videoId, 'video.capture');
    return this.db.transaction((tx) => this.confirmInTransaction(user, row, analysisId, input, tx));
  }

  private async confirmInTransaction(
    user: AuthUser,
    row: VideoRow,
    analysisId: string,
    input: { measuredOn?: string; confirmedOutlier?: boolean },
    tx: Tx,
  ) {
    const videoId = row.id;
    const [a] = await tx
      .select()
      .from(s.videoAnalyses)
      .where(and(eq(s.videoAnalyses.id, analysisId), eq(s.videoAnalyses.videoId, videoId)))
      .for('update');
    if (!a) throw new NotFoundError('Analysis');
    if (a.confirmedAt)
      throw new RuleViolationError('already_confirmed', 'This measurement is already a result');
    const attempts = a.outputs.reps;
    if (a.kind === 'reps' && Array.isArray(attempts) && !attempts.length)
      throw new RuleViolationError('no_rep_cycle', 'No complete movement cycle was detected.');
    const [version] = await tx
      .select({ id: s.testVersions.id })
      .from(s.testVersions)
      .where(eq(s.testVersions.testCode, row.testCode))
      .orderBy(desc(s.testVersions.version))
      .limit(1);
    if (!version) throw new NotFoundError('Test');
    const outcome = await this.assessment.recordResult(
      {
        id: uuidv7(),
        athleteId: row.athleteId,
        testVersionId: version.id,
        attempts: [(a.outputs as { value: number }).value],
        method: 'video',
        measuredOn: input.measuredOn ?? istToday(),
        status: 'valid',
        confirmedOutlier: input.confirmedOutlier ?? false,
      },
      { user, tx },
    );
    const now = new Date();
    const [saved] = await tx
      .update(s.videoAnalyses)
      .set({ confirmedBy: user.userId, confirmedAt: now, resultId: outcome.row.id, updatedAt: now })
      .where(eq(s.videoAnalyses.id, analysisId))
      .returning();
    await tx
      .update(s.videoAssets)
      .set({ resultId: outcome.row.id, updatedAt: now })
      .where(eq(s.videoAssets.id, videoId));
    return { analysis: this.analysisView(saved!), resultId: outcome.row.id, value: outcome.row.value };
  }

  async annotate(
    user: AuthUser,
    id: string,
    input: { frame: number; kind: 'line' | 'angle' | 'text'; data: Record<string, unknown> },
  ) {
    await this.load(user, id, 'video.view');
    const [a] = await this.db
      .insert(s.videoAnnotations)
      .values({ videoId: id, frame: input.frame, kind: input.kind, data: input.data, createdBy: user.userId })
      .returning();
    return {
      id: a!.id,
      frame: a!.frame,
      kind: a!.kind,
      data: a!.data,
      createdAt: a!.createdAt.toISOString(),
    };
  }

  async remove(user: AuthUser, id: string) {
    const row = await this.load(user, id, 'video.capture');
    await this.erase([row]);
    return { id, deleted: true };
  }

  /**
   * Retention (FR-VID-04, DPDP): videos past their retention date, and every video of an athlete whose video
   * consent is no longer in force, lose their bytes and become tombstones. Analyses and confirmed results stay.
   */
  async purge(now = new Date()) {
    const covered = await this.consent.capturePredicate('video');
    const today = istToday(now);
    const candidates = await this.db
      .select({ v: s.videoAssets, purposes: s.athletes.consentPurposes })
      .from(s.videoAssets)
      .innerJoin(s.athletes, eq(s.athletes.id, s.videoAssets.athleteId))
      .where(isNull(s.videoAssets.deletedAt));
    const due = candidates.filter((c) => c.v.retentionUntil < today || !covered(c.purposes)).map((c) => c.v);
    await this.erase(due);
    return { purged: due.length };
  }

  private async erase(rows: VideoRow[]) {
    for (const row of rows) {
      if (row.fileId) {
        const [f] = await this.db.select().from(s.files).where(eq(s.files.id, row.fileId));
        if (f) await this.storage.delete(f.storageKey);
      }
      await this.db
        .update(s.videoAssets)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(s.videoAssets.id, row.id));
    }
  }

  private videoView(r: VideoRow) {
    return {
      id: r.id,
      athleteId: r.athleteId,
      testCode: r.testCode,
      frameRate: r.frameRate,
      durationMs: r.durationMs,
      uploadReason: r.uploadReason,
      hasFile: r.fileId !== null,
      resultId: r.resultId,
      retentionUntil: r.retentionUntil,
      createdAt: r.createdAt.toISOString(),
    };
  }

  private analysisView(a: AnalysisRow) {
    const outputs = { ...a.outputs };
    delete outputs.coaching_en;
    delete outputs.coaching_hi;
    return {
      id: a.id,
      videoId: a.videoId!,
      kind: a.kind,
      modelVersion: a.modelVersion,
      frameRate: a.frameRate,
      value: (a.outputs as { value: number }).value,
      outputs,
      confidence: a.confidence,
      confirmed: a.confirmedAt !== null,
      resultId: a.resultId,
      confirmedAt: a.confirmedAt?.toISOString() ?? null,
      createdAt: a.createdAt.toISOString(),
    };
  }
}
