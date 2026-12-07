import { and, desc, eq } from 'drizzle-orm';
import {
  TOKEN_RE,
  checkGrounding,
  countWords,
  istToday,
  lastCompletePeriod,
  limitWords,
  parsePeriod,
  pseudonymiser,
  type KnownIdentifier,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { Lang } from '@khel/i18n';
import type { NarrativeKind, NarrativeWriter } from '../../adapters/llm';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { DashboardService } from '../dashboards/service';
import { athleteFacts } from '../reports/athlete-facts';
import {
  athleteIdentifiers,
  athleteNarrativeFacts,
  athleteTemplate,
  reportIdentifiers,
  reportNarrativeFacts,
  reportTemplate,
} from './facts';

type ReportNarrativeKind = Extract<NarrativeKind, 'institution_report' | 'district_report'>;
const SUBJECT: Record<NarrativeKind, 'athlete' | 'institution' | 'district'> = {
  athlete_summary: 'athlete',
  institution_report: 'institution',
  district_report: 'district',
};

/** Why a draft came from the template rather than the AI writer; kept with the draft for review. */
export type FallbackReason =
  | 'disabled'
  | 'no_writer'
  | 'ai_unavailable'
  | 'ai_refused'
  | 'unreadable'
  | 'unknown_token'
  | 'too_long'
  | 'ungrounded';

interface Composed {
  text: string;
  generator: 'llm' | 'template';
  model: string | null;
  grounded: boolean;
  fallback: FallbackReason | null;
  unsupported: string[];
}

type Row = typeof s.narratives.$inferSelect;

/**
 * AI-drafted narratives (FR-NAR-01, 02, 04). The writer sees only pseudonymised facts; its reply has the
 * names put back, must stay within the word limit and may only use numbers present in the facts. Anything
 * else is discarded for the deterministic template. Every draft waits for a reviewer: athletes and guardians
 * see only approved text, and regenerating keeps earlier versions.
 */
export class NarrativeService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly dashboards: DashboardService,
    private readonly writer: NarrativeWriter | undefined,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private period(key: string | undefined) {
    if (!key) return lastCompletePeriod('month', istToday(this.now()));
    const p = parsePeriod(key);
    if (!p || p.kind !== 'month' || p.from > istToday(this.now()))
      throw new RuleViolationError('invalid_period', 'Choose a month that has started, as YYYY-MM', [
        { path: 'period', message: 'Expected a past or current month' },
      ]);
    return p;
  }

  /** Drafts with the AI writer when it is set up and its text passes every check; else the template. */
  private async compose(
    kind: NarrativeKind,
    lang: Lang,
    maxWords: number,
    facts: Record<string, unknown>,
    known: KnownIdentifier[],
    template: () => string,
  ): Promise<Composed> {
    const fallback = (reason: FallbackReason, unsupported: string[] = []): Composed => ({
      text: limitWords(template(), maxWords),
      generator: 'template',
      model: null,
      grounded: true,
      fallback: reason,
      unsupported,
    });
    if (!(await this.config.get<boolean>('narratives.enabled'))) return fallback('disabled');
    if (!this.writer) return fallback('no_writer');
    const p = pseudonymiser(known);
    let raw: string;
    try {
      raw = await this.writer.write({ kind, lang, maxWords, facts: p.hideDeep(facts) });
    } catch (err) {
      const code = (err as { code?: string }).code;
      return fallback(code === 'ai_refused' || code === 'unreadable' ? code : 'ai_unavailable');
    }
    const text = p.restore(raw).trim();
    if (!text || text.match(TOKEN_RE)) return fallback('unknown_token');
    if (countWords(text) > maxWords) return fallback('too_long');
    const g = checkGrounding(text, facts);
    if (!g.grounded) return fallback('ungrounded', g.unsupported);
    return {
      text,
      generator: 'llm',
      model: this.writer.model,
      grounded: true,
      fallback: null,
      unsupported: [],
    };
  }

  private async store(
    kind: NarrativeKind,
    subjectId: string,
    lang: Lang,
    period: string,
    facts: Record<string, unknown>,
    c: Composed,
  ) {
    const [row] = await this.db
      .insert(s.narratives)
      .values({
        subjectType: SUBJECT[kind],
        subjectId,
        kind,
        lang,
        period,
        text: c.text,
        facts: { ...facts, _draft: { fallback: c.fallback, unsupported: c.unsupported } },
        generator: c.generator,
        model: c.model,
        grounded: c.grounded,
      })
      .returning();
    return this.view(row!);
  }

  /* ------------------------------------ drafting ------------------------------------ */

  async draftAthlete(user: AuthUser, athleteId: string, input: { lang?: Lang; period?: string }) {
    await this.policy.assertAthlete(user, 'narratives.approve', athleteId);
    const period = this.period(input.period);
    const lang = input.lang ?? 'en';
    const raw = await athleteFacts(this.db, athleteId, period);
    const facts = athleteNarrativeFacts(raw, period.key, lang);
    const maxWords = await this.config.get<number>('narratives.max_words');
    const c = await this.compose(
      'athlete_summary',
      lang,
      maxWords,
      { ...facts },
      athleteIdentifiers(raw),
      () => athleteTemplate(facts, lang),
    );
    return this.store('athlete_summary', athleteId, lang, period.key, { ...facts }, c);
  }

  private async assertNode(user: AuthUser, kind: ReportNarrativeKind, subjectId: string) {
    if (kind === 'institution_report')
      return this.policy.assertInstitution(user, 'narratives.approve', subjectId);
    await this.policy.require(user, 'narratives.approve');
    if (!(await this.policy.containsNode(user, 'district', subjectId))) throw new NotFoundError('District');
  }

  async draftReport(
    user: AuthUser,
    input: { kind: ReportNarrativeKind; subjectId: string; lang?: Lang; period?: string },
  ) {
    await this.assertNode(user, input.kind, input.subjectId);
    const period = this.period(input.period);
    const lang = input.lang ?? 'en';
    const summary = await this.dashboards.build(
      { level: SUBJECT[input.kind] as 'institution' | 'district', id: input.subjectId },
      period.key,
      this.now(),
    );
    const facts = reportNarrativeFacts(summary, lang);
    const maxWords = await this.config.get<number>('narratives.report_max_words');
    const c = await this.compose(input.kind, lang, maxWords, { ...facts }, reportIdentifiers(summary), () =>
      reportTemplate(facts, lang),
    );
    return this.store(input.kind, input.subjectId, lang, period.key, { ...facts }, c);
  }

  /* ------------------------------------ reading ------------------------------------ */

  private async isReviewer(user: AuthUser) {
    return (await this.policy.ruleFor(user.role, 'narratives.approve')) !== undefined;
  }

  /** Staff who review see every version, newest first; others (athlete, guardian) the latest approved per language. */
  async forAthlete(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, 'athletes.view', athleteId);
    const rows = await this.db
      .select()
      .from(s.narratives)
      .where(and(eq(s.narratives.subjectType, 'athlete'), eq(s.narratives.subjectId, athleteId)))
      .orderBy(desc(s.narratives.createdAt));
    if (await this.isReviewer(user)) return Promise.all(rows.map((r) => this.view(r)));
    const approved = rows
      .filter((r) => r.status === 'approved')
      .sort((a, b) => (b.approvedAt?.getTime() ?? 0) - (a.approvedAt?.getTime() ?? 0));
    const seen = new Set<string>();
    const out = approved.filter((r) => !seen.has(r.lang) && Boolean(seen.add(r.lang)));
    return Promise.all(out.map((r) => this.view(r, { public: true })));
  }

  async forReport(user: AuthUser, q: { kind: ReportNarrativeKind; subjectId: string; period?: string }) {
    await this.assertNode(user, q.kind, q.subjectId);
    const rows = await this.db
      .select()
      .from(s.narratives)
      .where(
        and(
          eq(s.narratives.kind, q.kind),
          eq(s.narratives.subjectId, q.subjectId),
          q.period ? eq(s.narratives.period, q.period) : undefined,
        ),
      )
      .orderBy(desc(s.narratives.createdAt));
    return Promise.all(rows.map((r) => this.view(r)));
  }

  /** The approved text for a report section, if a reviewer has approved one for this subject and period. */
  async approvedFor(kind: NarrativeKind, subjectId: string, period: string, lang: Lang) {
    const [row] = await this.db
      .select()
      .from(s.narratives)
      .where(
        and(
          eq(s.narratives.kind, kind),
          eq(s.narratives.subjectId, subjectId),
          eq(s.narratives.period, period),
          eq(s.narratives.lang, lang),
          eq(s.narratives.status, 'approved'),
        ),
      )
      .orderBy(desc(s.narratives.approvedAt))
      .limit(1);
    return row ? this.view(row) : null;
  }

  /* ------------------------------------ review ------------------------------------ */

  private async load(user: AuthUser, id: string) {
    const [row] = await this.db.select().from(s.narratives).where(eq(s.narratives.id, id));
    if (!row) throw new NotFoundError('Narrative');
    if (row.kind === 'athlete_summary')
      await this.policy.assertAthlete(user, 'narratives.approve', row.subjectId);
    else await this.assertNode(user, row.kind, row.subjectId);
    return row;
  }

  private async checkLength(row: Row, text: string) {
    const max = await this.config.get<number>(
      row.kind === 'athlete_summary' ? 'narratives.max_words' : 'narratives.report_max_words',
    );
    if (countWords(text) > max)
      throw new RuleViolationError('too_long', `Keep the text to ${max} words`, [
        { path: 'text', message: `At most ${max} words` },
      ]);
  }

  /** A reviewer's edit of a draft; approved and rejected versions stay as they were. */
  async edit(user: AuthUser, id: string, text: string) {
    const row = await this.load(user, id);
    if (row.status !== 'draft')
      throw new RuleViolationError('not_draft', 'Only a draft can be edited; generate a new version instead');
    await this.checkLength(row, text);
    const [saved] = await this.db
      .update(s.narratives)
      .set({ editedText: text.trim(), updatedAt: new Date() })
      .where(eq(s.narratives.id, id))
      .returning();
    return this.view(saved!);
  }

  async decide(user: AuthUser, id: string, input: { decision: 'approve' | 'reject'; text?: string }) {
    const row = await this.load(user, id);
    if (row.status !== 'draft')
      throw new RuleViolationError('not_draft', 'This version has already been decided');
    if (input.text !== undefined) await this.checkLength(row, input.text);
    const approve = input.decision === 'approve';
    const [saved] = await this.db
      .update(s.narratives)
      .set({
        status: approve ? 'approved' : 'rejected',
        editedText: input.text !== undefined ? input.text.trim() : row.editedText,
        approvedBy: approve ? user.userId : null,
        approvedAt: approve ? this.now() : null,
        updatedAt: new Date(),
      })
      .where(eq(s.narratives.id, id))
      .returning();
    return this.view(saved!);
  }

  /* ------------------------------------ view ------------------------------------ */

  private async view(r: Row, opts: { public?: boolean } = {}) {
    const [approver] = r.approvedBy
      ? await this.db
          .select({ name: s.users.displayName, nameHi: s.users.displayNameHi })
          .from(s.users)
          .where(eq(s.users.id, r.approvedBy))
      : [];
    const draft = (r.facts as { _draft?: { fallback: FallbackReason | null; unsupported: string[] } })._draft;
    const maxWords = await this.config.get<number>(
      r.kind === 'athlete_summary' ? 'narratives.max_words' : 'narratives.report_max_words',
    );
    return {
      id: r.id,
      kind: r.kind,
      subjectType: r.subjectType,
      subjectId: r.subjectId,
      lang: r.lang,
      period: r.period,
      /** What readers see: the reviewer's edit if any, else the draft. */
      text: r.editedText ?? r.text,
      draftText: opts.public ? null : r.text,
      edited: r.editedText !== null && r.editedText !== r.text,
      generator: r.generator,
      model: opts.public ? null : r.model,
      grounded: r.grounded,
      fallback: opts.public ? null : (draft?.fallback ?? null),
      unsupported: opts.public ? [] : (draft?.unsupported ?? []),
      status: r.status,
      /** The configured word limit for this kind, for the reviewer's editor. */
      maxWords,
      approvedBy: approver ? { name: approver.name, nameHi: approver.nameHi } : null,
      approvedAt: r.approvedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    };
  }
}

export type NarrativeView = Awaited<ReturnType<NarrativeService['approvedFor']>>;
