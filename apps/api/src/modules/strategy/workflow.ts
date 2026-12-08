import { createHash } from 'node:crypto';
import { and, eq, gt, isNull, or, desc } from 'drizzle-orm';
import { z } from 'zod';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { schema as s } from '@khel/db';
import {
  canonicalJson,
  istToday,
  watermarkText,
  exportNeedsApproval,
  type StrategyObjective,
  type StrategyReport,
} from '@khel/core';
import type { AuthUser } from '../../policy/types';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../lib/errors';
import { renderReport, type ReportDoc } from '../reports/document';
import { planningEnabled } from './access';
import { translate } from '@khel/i18n';
type Evaluate = (u: AuthUser, o: StrategyObjective) => Promise<StrategyReport>;
const digest = (r: StrategyReport) => createHash('sha256').update(canonicalJson(r)).digest('hex');
export function workflow(app: FastifyInstance, check: Evaluate) {
  const { db, policy, config } = app.services,
    api = app.withTypeProvider<ZodTypeProvider>();
  const rev = s.strategyRevisions,
    review = s.strategyReviews,
    task = s.strategyTasks,
    p = s.positions;
  const params = z.object({ id: z.uuid() });
  const options = (permission: string) => ({
    permission,
    audit: { object: 'strategy_review', sensitive: true },
  });
  async function context(u: AuthUser, id: string) {
    const [row] = await db
      .select({ rev, position: p })
      .from(rev)
      .innerJoin(p, eq(p.id, rev.positionId))
      .where(eq(rev.id, id));
    if (
      !row ||
      !row.position.isActive ||
      row.position.holderUserId !== row.rev.ownerId ||
      (row.position.expiresAt && row.position.expiresAt <= new Date())
    )
      throw new NotFoundError('Revision');
    const own = row.rev.ownerId === u.userId && row.rev.positionId === u.positionId;
    if (!own) {
      await policy.require(u, 'strategy.review');
      if (!(await policy.containsNode(u, row.position.scopeLevel, row.position.scopeId)))
        throw new NotFoundError('Revision');
      for (const cap of ['results.view', 'athletes.view', 'competitions.view', 'strategy.plan'])
        await policy.require(u, cap);
    }
    const actor: AuthUser = {
      userId: row.rev.ownerId,
      positionId: row.rev.positionId,
      role: row.position.role,
      scopeId: row.position.scopeId,
      scopeLevel: row.position.scopeLevel,
      deviceId: null,
      demo: row.position.isDemo,
    };
    if (!(await planningEnabled(app.services, actor))) throw new NotFoundError('Revision');
    const report = await check(actor, row.rev.objective);
    if (!own) {
      const visible = await check(u, row.rev.objective);
      const permitted = new Set(visible.categories.flatMap((c) => c.rows.map((x) => x.resultId)));
      if (report.categories.some((c) => c.rows.some((x) => !permitted.has(x.resultId))))
        throw new NotFoundError('Revision');
    }
    return { own, revision: row.rev, report, hash: digest(report) };
  }
  api.post('/strategy/revisions/:id/submit', {
    config: options('strategy.plan'),
    schema: { params, body: z.object({ dueOn: z.iso.date() }).strict() },
    handler: async (req) => {
      const { own, hash, revision } = await context(req.user!, req.params.id);
      if (!own) throw new ForbiddenError();
      if (revision.evidence && revision.evidence.digest !== hash)
        throw new ConflictError('Evidence changed since this revision was saved');
      const [meet] = await db
        .select()
        .from(s.competitions)
        .where(eq(s.competitions.id, revision.competitionId));
      if (!meet || req.body.dueOn < istToday() || req.body.dueOn > meet.startOn)
        throw new ValidationError('Choose a review date between today and the competition');
      const [saved] = await db
        .insert(review)
        .values({ revisionId: revision.id, state: 'submitted', digest: hash, dueOn: req.body.dueOn })
        .onConflictDoNothing()
        .returning();
      if (!saved) throw new ConflictError('Revision already submitted');
      req.auditContext = { objectId: saved.id };
      return { id: saved.id };
    },
  });
  api.get('/strategy/reviews', {
    config: options('strategy.plan'),
    handler: async (req) => {
      const u = req.user!,
        canReview = await policy.ruleFor(u.role, 'strategy.review'),
        items = [];
      const rows = await db
        .select({
          id: review.id,
          revisionId: rev.id,
          label: rev.label,
          state: review.state,
          dueOn: review.dueOn,
          ownerId: rev.ownerId,
          positionId: p.id,
          scopeLevel: p.scopeLevel,
          scopeId: p.scopeId,
        })
        .from(review)
        .innerJoin(rev, eq(rev.id, review.revisionId))
        .innerJoin(
          p,
          and(
            eq(p.id, rev.positionId),
            eq(p.holderUserId, rev.ownerId),
            eq(p.isActive, true),
            or(isNull(p.expiresAt), gt(p.expiresAt, new Date())),
          ),
        )
        .where(canReview ? undefined : and(eq(rev.ownerId, u.userId), eq(rev.positionId, u.positionId)))
        .orderBy(desc(review.createdAt))
        .limit(200);
      for (const r of rows) {
        const own = r.ownerId === u.userId && r.positionId === u.positionId;
        if (own || (canReview && (await policy.containsNode(u, r.scopeLevel, r.scopeId))))
          items.push({
            id: r.id,
            revisionId: r.revisionId,
            label: r.label,
            state: r.state,
            dueOn: r.dueOn,
            canDecide: !!canReview && r.ownerId !== u.userId,
          });
      }
      return items;
    },
  });
  async function reviewed(u: AuthUser, id: string) {
    const [r] = await db.select().from(review).where(eq(review.id, id));
    if (!r) throw new NotFoundError('Review');
    const c = await context(u, r.revisionId);
    return { r, ...c };
  }
  api.get('/strategy/reviews/:id', {
    config: options('strategy.plan'),
    schema: { params },
    handler: async (req) => {
      const { r, hash, report } = await reviewed(req.user!, req.params.id);
      return { report, stale: r.digest !== hash, reason: r.reason };
    },
  });
  api.post('/strategy/reviews/:id/decision', {
    config: options('strategy.review'),
    schema: {
      params,
      body: z.object({ approve: z.boolean(), reason: z.string().trim().min(1).max(300) }).strict(),
    },
    handler: async (req) => {
      const { revision, report, r, hash } = await reviewed(req.user!, req.params.id);
      if (revision.ownerId === req.user!.userId) throw new ForbiddenError('A different reviewer must decide');
      if (hash !== r.digest && req.body.approve)
        throw new ConflictError('Evidence changed. Request a fresh revision.');
      const assignments = report.categories.flatMap((c) =>
        c.rows
          .filter((x) => x.allocated)
          .map((x) => ({
            reviewId: r.id,
            resultId: x.resultId,
            assessmentId: x.assessment?.resultId,
          })),
      );
      await db.transaction(async (tx) => {
        const [changed] = await tx
          .update(review)
          .set({
            state: req.body.approve ? 'approved' : 'returned',
            reviewerId: req.user!.userId,
            reason: req.body.reason,
          })
          .where(and(eq(review.id, r.id), eq(review.state, 'submitted')))
          .returning();
        if (!changed) throw new ConflictError('Already decided');
        if (req.body.approve && assignments.length) await tx.insert(task).values(assignments);
      });
      req.auditContext = { objectId: r.id };
      return { decided: true };
    },
  });
  api.get('/strategy/reviews/:id/pdf', {
    config: options('data.export'),
    schema: { params, querystring: z.object({ lang: z.enum(['en', 'hi']).default('en') }) },
    handler: async (req, reply) => {
      await policy.require(req.user!, 'strategy.plan');
      const { r, report, hash, revision } = await reviewed(req.user!, req.params.id);
      if (r.state !== 'approved' || r.digest !== hash)
        throw new ConflictError('A current approved revision is required');
      const subjects = new Set(report.categories.flatMap((c) => c.rows.map((x) => x.subject)));
      const limits = await config.get<{ approvalRows: number; maxRows: number }>('exports.settings');
      if (
        report.categories.reduce((sum, c) => sum + c.rows.length, 0) > limits.maxRows ||
        exportNeedsApproval(
          subjects.size,
          limits.approvalRows,
          !!(await policy.ruleFor(req.user!.role, 'exports.approve')),
        )
      )
        throw new ForbiddenError('This export requires Directorate authority');
      const lang = req.query.lang,
        L = (k: string) => translate(lang, 'strategy.' + k),
        at = new Date();
      const [meet] = await db
        .select()
        .from(s.competitions)
        .where(eq(s.competitions.id, revision.competitionId));
      const events = await db.select().from(s.sportEvents).where(eq(s.sportEvents.sportId, meet!.sportId));
      const doc: ReportDoc = {
        title: L('title'),
        place: revision.label,
        period: istToday(at),
        meta: [
          [L('competition'), (lang === 'hi' ? meet!.nameHi : null) ?? meet!.name],
          [L('target'), String(report.target)],
          [L('bound'), String(report.ceiling ?? L('unknown'))],
          [L('allocated'), String(report.allocated)],
          [L('due'), r.dueOn],
          [L('reason'), r.reason ?? '—'],
        ],
        sections: report.categories.map((c) => {
          const e = events.find((x) => x.id === c.category.eventId);
          return {
            heading: [
              (lang === 'hi' ? e?.nameHi : null) ?? e?.name,
              c.category.ageCategory,
              c.category.sex,
            ].join(' · '),
            lines: [
              [L('source'), c.category.source],
              [L('quota'), String(c.category.entryLimit)],
              [L('awards'), String(c.category.awards)],
              [
                L('reference'),
                c.category.reference === null ? L('unknown') : c.category.reference + ' ' + e?.unit,
              ],
            ],
            table: {
              columns: ['candidate', 'observed', 'mark', 'gap', 'action'].map((k) => ({ label: L(k) })),
              rows: c.rows.map((x) => [
                x.subject,
                x.observedOn,
                x.value + ' ' + x.unit,
                String(x.shortfall ?? L('unknown')),
                L(x.allocated ? 'prepare' : x.shortfall === null ? 'verify' : 'reserve'),
              ]),
            },
          };
        }),
        notes: [L('unvalidated')],
      };
      req.auditContext = { objectId: r.id };
      return reply
        .type('application/pdf')
        .header('cache-control', 'no-store')
        .send(
          await renderReport(
            doc,
            watermarkText({
              userName: req.user!.userId,
              positionTitle: req.user!.role,
              at: at.toISOString(),
              exportId: r.id,
            }),
            at,
            lang,
          ),
        );
    },
  });
}
