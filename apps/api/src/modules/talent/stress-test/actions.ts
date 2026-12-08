import { count, eq } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { selectionScenario, type ReviewResponseInput } from '@khel/core';
import { ConflictError, NotFoundError, RuleViolationError, ValidationError } from '../../../lib/errors';
import type { AuthUser } from '../../../policy/types';
import type { SelectionReviews } from './service';

export class SelectionReviewActions {
  constructor(private readonly reviews: SelectionReviews) {}
  async scenario(user: AuthUser, id: string, runId: string, weights: Record<string, number>) {
    const r = this.reviews;
    return r.db.transaction(async (tx) => {
      const { run, stale, sel } = await r.load(tx, user, id, runId);
      r.assertOpen(sel.status);
      if (stale || run.status !== 'completed') throw new ConflictError('Run a current review first');
      const [used] = await tx
        .select({ n: count() })
        .from(s.selectionReviewScenarios)
        .where(eq(s.selectionReviewScenarios.runId, runId));
      if (used!.n >= run.settings.maxScenarios)
        throw new RuleViolationError('scenario_limit', 'This review reached its scenario limit');
      let analysis;
      try {
        analysis = selectionScenario(run.rubric, run.candidates, weights, run.settings);
      } catch {
        throw new ValidationError('Weights must sum to one and stay within the approved ranges');
      }
      await tx.insert(s.selectionReviewScenarios).values({ runId, weights, analysis, actorId: user.userId });
      await r.log(tx, user, id, 'scenario', { runId, weights });
      return analysis;
    });
  }
  async respond(user: AuthUser, id: string, runId: string, input: ReviewResponseInput) {
    const r = this.reviews;
    return r.db.transaction(async (tx) => {
      const { run, stale, sel } = await r.load(tx, user, id, runId);
      r.assertOpen(sel.status);
      if (stale || run.status !== 'completed' || run.reviewedAt)
        throw new ConflictError('This review is stale, incomplete or closed');
      if (!run.analysis.findings.some((f) => f.id === input.findingId)) throw new NotFoundError('Finding');
      const [saved] = await tx
        .insert(s.selectionReviewResponses)
        .values({ runId, ...input, actorId: user.userId })
        .returning({ id: s.selectionReviewResponses.id });
      await r.log(tx, user, id, 'response', { runId, ...input });
      return saved!;
    });
  }
  async close(user: AuthUser, id: string, runId: string, reason: string) {
    const r = this.reviews;
    return r.db.transaction(async (tx) => {
      const { run, stale, sel, manage } = await r.load(tx, user, id, runId);
      if (!manage) throw new NotFoundError('Review');
      r.assertOpen(sel.status);
      if (stale || run.status !== 'completed') throw new ConflictError('Run a current review first');
      if (run.reviewedAt) return { id: run.id };
      const rows = await tx
        .select()
        .from(s.selectionReviewResponses)
        .where(eq(s.selectionReviewResponses.runId, runId))
        .orderBy(s.selectionReviewResponses.createdAt);
      const latest = new Map(rows.map((x) => [x.findingId, x]));
      if (
        run.analysis.findings.some((f) => !latest.has(f.id) || latest.get(f.id)!.action === 'needs_evidence')
      )
        throw new RuleViolationError(
          'unresolved_findings',
          'Respond to every finding and resolve evidence requests before closing',
        );
      await tx
        .update(s.selectionReviewRuns)
        .set({ reviewedAt: new Date(), reviewedBy: user.userId, reviewedReason: reason })
        .where(eq(s.selectionReviewRuns.id, runId));
      await r.log(tx, user, id, 'closed', { runId, reason });
      return { id: runId };
    });
  }
  async export(user: AuthUser, id: string, runId: string) {
    return this.reviews.db.transaction(async (tx) => {
      const view = await this.reviews.view(tx, user, id, runId);
      const scenarios = await tx
        .select({
          id: s.selectionReviewScenarios.id,
          createdAt: s.selectionReviewScenarios.createdAt,
          weights: s.selectionReviewScenarios.weights,
          analysis: s.selectionReviewScenarios.analysis,
        })
        .from(s.selectionReviewScenarios)
        .where(eq(s.selectionReviewScenarios.runId, runId))
        .orderBy(s.selectionReviewScenarios.createdAt);
      await this.reviews.log(tx, user, id, 'export', { runId, masked: true });
      return {
        format: 'khel-selection-review-v1',
        advisory: true,
        exportedAt: new Date().toISOString(),
        ...view,
        scenarios,
      };
    });
  }
}
