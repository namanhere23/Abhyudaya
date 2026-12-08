import { and, desc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import {
  analyseSelection,
  selectionRubric,
  selectionReviewSettings,
  type SelectionRubric,
  type ReviewRun,
} from '@khel/core';
import { ConflictError, NotFoundError, RuleViolationError } from '../../../lib/errors';
import type { AuthUser } from '../../../policy/types';
import type { ConfigService } from '../../config/service';
import type { AuditService } from '../../../plugins/audit';
import type { Selections } from '../selections';
import { composeSelectionReview, type SelectionReviewWriter } from '../../../adapters/llm/selection-review';
import { reviewEvidence, reviewFingerprint } from './evidence';
import { currentSelectionPrincipal } from '../../users/selection-principal';
import { selectionSubjects } from '../../registry/selection-evidence';

export class SelectionReviews {
  constructor(
    readonly db: Db,
    readonly selections: Selections,
    readonly config: ConfigService,
    readonly audit: AuditService,
    readonly demo: boolean,
    readonly writer?: SelectionReviewWriter,
  ) {}

  async settings(tx?: DbOrTx) {
    return selectionReviewSettings.parse(await this.config.get('selection.stress_test', tx));
  }
  async log(tx: DbOrTx, user: AuthUser, id: string, action: string, details: Record<string, unknown> = {}) {
    await this.audit.append(
      {
        actorUserId: user.userId,
        actorRole: user.role,
        objectType: 'selection',
        objectId: id,
        action: `selection.review.${action}`,
        details,
        isDemo: user.demo,
      },
      tx,
    );
  }
  async latest(tx: DbOrTx, id: string) {
    const [row] = await tx
      .select()
      .from(s.selectionRubrics)
      .where(eq(s.selectionRubrics.selectionId, id))
      .orderBy(desc(s.selectionRubrics.version))
      .limit(1);
    return row;
  }
  assertOpen(status: string) {
    if (status === 'closed' || status === 'decided')
      throw new RuleViolationError('selection_closed', 'This selection is finalized');
  }
  async setup(user: AuthUser, id: string) {
    return this.db.transaction(async (tx) => {
      const { sel, manage } = await this.selections.access(user, id, tx);
      const cfg = await this.settings(tx);
      const evidence = await reviewEvidence(tx, id);
      const rubric = await this.latest(tx, id);
      const runs = await tx
        .select({
          id: s.selectionReviewRuns.id,
          createdAt: s.selectionReviewRuns.createdAt,
          status: s.selectionReviewRuns.status,
          lang: s.selectionReviewRuns.lang,
        })
        .from(s.selectionReviewRuns)
        .where(eq(s.selectionReviewRuns.selectionId, id))
        .orderBy(desc(s.selectionReviewRuns.createdAt))
        .limit(50);
      await this.log(tx, user, id, 'view');
      return {
        enabled: cfg.enabled || this.demo,
        canManage: manage,
        open: !['decided', 'closed'].includes(sel.status),
        revision: sel.reviewRevision,
        catalog: evidence.catalog,
        suggestedFrom: evidence.suggestedFrom,
        asOf: evidence.asOf,
        rubric: rubric?.rubric ?? null,
        runs: runs.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
      };
    });
  }
  async approve(
    user: AuthUser,
    id: string,
    input: { rubric: SelectionRubric; reason: string; expectedRevision: number },
  ) {
    return this.db.transaction(async (tx) => {
      const { sel, manage } = await this.selections.access(user, id, tx);
      if (!manage) throw new NotFoundError('Selection');
      this.assertOpen(sel.status);
      if (sel.reviewRevision !== input.expectedRevision)
        throw new ConflictError('Selection changed; reload before approving');
      const current = await this.latest(tx, id);
      const rubric = selectionRubric.parse(input.rubric);
      if (rubric.version !== (current?.version ?? 0) + 1) throw new ConflictError('Rubric version changed');
      const { catalog, asOf } = await reviewEvidence(tx, id);
      if (
        rubric.asOf > asOf ||
        rubric.criteria.some((c) => !catalog.some((x) => x.key === c.key && x.basis === c.basis))
      )
        throw new RuleViolationError(
          'unsupported_rubric',
          'Choose an available test basis and a nonfuture cutoff',
        );
      const [saved] = await tx
        .insert(s.selectionRubrics)
        .values({
          selectionId: id,
          version: rubric.version,
          rubric,
          approvedBy: user.userId,
          reason: input.reason,
        })
        .returning({ id: s.selectionRubrics.id });
      await tx
        .update(s.selectionEvents)
        .set({ reviewRevision: sql`${s.selectionEvents.reviewRevision}+1` })
        .where(eq(s.selectionEvents.id, id));
      await this.log(tx, user, id, 'rubric_approved', {
        rubricId: saved!.id,
        version: rubric.version,
        reason: input.reason,
      });
      return saved!;
    });
  }
  async start(user: AuthUser, id: string, input: { lang: 'en' | 'hi'; requestId: string }) {
    const saved = await this.db.transaction(async (tx) => {
      const { sel } = await this.selections.access(user, id, tx);
      this.assertOpen(sel.status);
      const cfg = await this.settings(tx);
      if (!cfg.enabled && !this.demo)
        throw new RuleViolationError('feature_disabled', 'Selection stress test is disabled');
      const [existing] = await tx
        .select()
        .from(s.selectionReviewRuns)
        .where(
          and(
            eq(s.selectionReviewRuns.selectionId, id),
            eq(s.selectionReviewRuns.requestId, input.requestId),
          ),
        );
      if (existing) {
        if (existing.lang !== input.lang || existing.requestedBy !== user.userId)
          throw new ConflictError('Request ID already used');
        return { id: existing.id };
      }
      const rubric = await this.latest(tx, id);
      if (!rubric)
        throw new RuleViolationError('rubric_required', 'Approve a rubric before running a review');
      const evidence = await reviewEvidence(tx, id, rubric.rubric);
      if (!evidence.candidates.length)
        throw new RuleViolationError('empty_pool', 'Build the candidate pool first');
      if (evidence.candidates.length > cfg.maxCandidates)
        throw new RuleViolationError('pool_too_large', 'Candidate pool exceeds the configured limit');
      const analysis = analyseSelection(rubric.rubric, evidence.candidates, cfg);
      const [row] = await tx
        .insert(s.selectionReviewRuns)
        .values({
          selectionId: id,
          requestId: input.requestId,
          fingerprint: reviewFingerprint(sel.reviewRevision, rubric.rubric, evidence.candidates),
          requestedBy: user.userId,
          principal: { ...user, subjectIds: evidence.subjectIds },
          rubric: rubric.rubric,
          candidates: evidence.candidates,
          analysis,
          settings: { ...cfg, aiEnabled: cfg.aiEnabled && evidence.aiAllowed },
          lang: input.lang,
          fallback: cfg.aiEnabled && !evidence.aiAllowed ? 'consent_required' : null,
        })
        .returning({ id: s.selectionReviewRuns.id });
      await this.log(tx, user, id, 'started', { runId: row!.id });
      return row!;
    });
    await this.process(saved.id);
    return saved;
  }
  /** Durable lease: a crashed request can be picked up again, without holding a DB transaction over AI. */
  async process(runId: string) {
    const [pending] = await this.db
      .select()
      .from(s.selectionReviewRuns)
      .where(eq(s.selectionReviewRuns.id, runId));
    if (!pending || pending.status !== 'running') return;
    const now = new Date(),
      until = new Date(now.getTime() + pending.settings.timeoutMs * 2);
    const [run] = await this.db
      .update(s.selectionReviewRuns)
      .set({ leaseUntil: until })
      .where(
        and(
          eq(s.selectionReviewRuns.id, runId),
          eq(s.selectionReviewRuns.status, 'running'),
          or(isNull(s.selectionReviewRuns.leaseUntil), lt(s.selectionReviewRuns.leaseUntil, now)),
        ),
      )
      .returning();
    if (!run) return;
    try {
      const user = await currentSelectionPrincipal(this.db, run.principal as unknown as AuthUser);
      if (!user) throw new NotFoundError('Requester');
      const allowed = await this.db.transaction(async (tx) => {
        const { sel } = await this.selections.access(user, run.selectionId, tx);
        this.assertOpen(sel.status);
        const activeSettings = await this.settings(tx);
        const current = await reviewEvidence(tx, run.selectionId, run.rubric);
        return (
          (activeSettings.enabled || this.demo) &&
          activeSettings.aiEnabled &&
          current.aiAllowed &&
          reviewFingerprint(sel.reviewRevision, run.rubric, current.candidates) === run.fingerprint
        );
      });
      const cfg = { ...run.settings, aiEnabled: run.settings.aiEnabled && allowed };
      const result = await composeSelectionReview(run.analysis.findings, run.lang, cfg, this.writer);
      await this.db.transaction(async (tx) => {
        const { sel } = await this.selections.access(user, run.selectionId, tx);
        this.assertOpen(sel.status);
        const updated = await tx
          .update(s.selectionReviewRuns)
          .set({
            status: 'completed',
            ...result,
            fallback: run.fallback ?? result.fallback,
            leaseUntil: null,
          })
          .where(and(eq(s.selectionReviewRuns.id, runId), eq(s.selectionReviewRuns.leaseUntil, until)))
          .returning({ id: s.selectionReviewRuns.id });
        if (updated.length)
          await this.log(tx, user, run.selectionId, 'completed', { runId, mode: result.mode });
      });
    } catch {
      await this.db.transaction(async (tx) => {
        const updated = await tx
          .update(s.selectionReviewRuns)
          .set({ status: 'failed', fallback: 'access_or_processing_changed', leaseUntil: null })
          .where(and(eq(s.selectionReviewRuns.id, runId), eq(s.selectionReviewRuns.leaseUntil, until)))
          .returning({ id: s.selectionReviewRuns.id });
        if (updated.length)
          await this.log(tx, run.principal as unknown as AuthUser, run.selectionId, 'failed', { runId });
      });
    }
  }
  async recover() {
    const rows = await this.db
      .select({ id: s.selectionReviewRuns.id })
      .from(s.selectionReviewRuns)
      .where(
        and(
          eq(s.selectionReviewRuns.status, 'running'),
          or(isNull(s.selectionReviewRuns.leaseUntil), lt(s.selectionReviewRuns.leaseUntil, new Date())),
        ),
      )
      .limit(5);
    for (const r of rows) await this.process(r.id);
  }
  async load(tx: DbOrTx, user: AuthUser, id: string, runId: string) {
    const { sel, manage } = await this.selections.access(user, id, tx);
    const [run] = await tx
      .select()
      .from(s.selectionReviewRuns)
      .where(and(eq(s.selectionReviewRuns.id, runId), eq(s.selectionReviewRuns.selectionId, id)));
    if (!run) throw new NotFoundError('Review');
    const originalIds = Array.isArray(run.principal.subjectIds)
      ? run.principal.subjectIds.filter((v): v is string => typeof v === 'string')
      : [];
    const subjects = await selectionSubjects(tx, originalIds);
    if (
      subjects.length !== originalIds.length ||
      subjects.some((a) => a.status !== 'active' || !a.purposes.includes('development_monitoring'))
    )
      throw new NotFoundError('Review');
    const current = await reviewEvidence(tx, id, run.rubric);
    if (run.candidates.some((c) => c.evidence.length && current.restricted.includes(c.token)))
      throw new NotFoundError('Review');
    const stale = reviewFingerprint(sel.reviewRevision, run.rubric, current.candidates) !== run.fingerprint;
    return { run, sel, manage, stale };
  }
  async get(user: AuthUser, id: string, runId: string): Promise<ReviewRun> {
    return this.db.transaction(async (tx) => {
      const view = await this.view(tx, user, id, runId);
      await this.log(tx, user, id, 'run_viewed', { runId });
      return view;
    });
  }
  async view(tx: DbOrTx, user: AuthUser, id: string, runId: string): Promise<ReviewRun> {
    const { run, stale } = await this.load(tx, user, id, runId);
    const responses = await tx
      .select()
      .from(s.selectionReviewResponses)
      .where(eq(s.selectionReviewResponses.runId, runId))
      .orderBy(s.selectionReviewResponses.createdAt);
    return {
      id: run.id,
      createdAt: run.createdAt.toISOString(),
      status: run.status,
      stale,
      lang: run.lang,
      mode: run.mode,
      fallback: run.fallback,
      model: run.model,
      rubric: run.rubric,
      candidates: run.candidates,
      analysis: run.analysis,
      advice: run.advice as ReviewRun['advice'],
      responses: responses.map((r) => ({
        id: r.id,
        findingId: r.findingId,
        action: r.action as ReviewRun['responses'][number]['action'],
        reason: r.reason,
        createdAt: r.createdAt.toISOString(),
      })),
      reviewedAt: run.reviewedAt?.toISOString() ?? null,
      reviewedReason: run.reviewedReason,
    };
  }
}
