import { and, asc, between, desc, eq, gt, lte, sql } from 'drizzle-orm';
import { funnelLimits, type CoachCategory, type Period } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { ForbiddenError, NotFoundError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import { asDate, rowsOf } from '../talent/sql';
import type { ModelInfo, ReviewSettings } from './runner';

/** Who is asking about a coach: the coach themself, or an official above them in scope. */
export interface CoachAccess {
  coachId: string;
  own: boolean;
}

/**
 * Coaches see only their own record (rule `own_only`); asking for another coach is refused outright
 * (403), so coaches never see each other's summaries (FR-COA-02). Officials are limited to their scope
 * (404 outside it, so a record's existence is not revealed).
 */
export async function coachAccess(
  db: DbOrTx,
  policy: PolicyService,
  user: AuthUser,
  capability: string,
  coachId: string,
): Promise<CoachAccess> {
  const rule = await policy.require(user, capability, db);
  const [coach] = await db
    .select({ userId: s.coaches.userId })
    .from(s.coaches)
    .where(eq(s.coaches.id, coachId));
  const own = !!coach && coach.userId === user.userId;
  if (rule === 'own_only' || rule === 'own') {
    if (!own) throw new ForbiddenError('Coaches see only their own development review');
    return { coachId, own };
  }
  await policy.assertCoach(user, capability, coachId, db);
  return { coachId, own };
}

interface SummaryRow {
  id: string;
  sportId: string | null;
  sportName: string | null;
  sportNameHi: string | null;
  periodEnd: string;
  kind: 'descriptive' | 'index';
  estimate: number | null;
  lower: number | null;
  upper: number | null;
  probabilityAbove: number | null;
  category: CoachCategory;
  nAthletes: number;
  exposureMonths: number;
  retention: number | null;
  attendance: number | null;
  context: Record<string, unknown>;
  modelVersion: string;
  sharedAt: Date | null;
}

const ctx = (r: SummaryRow) =>
  r.context as {
    insufficientReasons?: string[];
    adjustedMean?: number | null;
    influenceFlipped?: boolean;
    model?: ModelInfo | null;
  } & Record<string, unknown>;

/** Reading reviews: the coach's own view, officials' views once shared, funnel plots and history. */
export class CoachReviews {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
  ) {}

  /** The coach record of a signed-in coach. */
  async myCoachId(user: AuthUser): Promise<string> {
    const [row] = await this.db
      .select({ id: s.coaches.id })
      .from(s.coaches)
      .where(and(eq(s.coaches.userId, user.userId), sql`${s.coaches.deletedAt} is null`));
    if (!row) throw new NotFoundError('Coach record');
    return row.id;
  }

  private async summaries(coachId: string, visibleFrom: Date | null, period?: Period): Promise<SummaryRow[]> {
    return this.db
      .select({
        id: s.coachSummaries.id,
        sportId: s.coachSummaries.sportId,
        sportName: s.sports.name,
        sportNameHi: s.sports.nameHi,
        periodEnd: s.coachSummaries.periodEnd,
        kind: s.coachSummaries.kind,
        estimate: s.coachSummaries.estimate,
        lower: s.coachSummaries.lower,
        upper: s.coachSummaries.upper,
        probabilityAbove: s.coachSummaries.probabilityAbove,
        category: s.coachSummaries.category,
        nAthletes: s.coachSummaries.nAthletes,
        exposureMonths: s.coachSummaries.exposureMonths,
        retention: s.coachSummaries.retention,
        attendance: s.coachSummaries.attendance,
        context: s.coachSummaries.context,
        modelVersion: s.coachSummaries.modelVersion,
        sharedAt: s.coachSummaries.sharedAt,
      })
      .from(s.coachSummaries)
      .leftJoin(s.sports, eq(s.sports.id, s.coachSummaries.sportId))
      .where(
        and(
          eq(s.coachSummaries.coachId, coachId),
          visibleFrom ? lte(s.coachSummaries.sharedAt, visibleFrom) : undefined,
          period ? between(s.coachSummaries.periodEnd, period.from, period.to) : undefined,
        ),
      )
      .orderBy(desc(s.coachSummaries.periodEnd), asc(s.sports.name));
  }

  /**
   * The development review: per period and sport, the descriptive summary and the index with their
   * uncertainty, context and the coach's notes. Below the thresholds the numbers are withheld and the
   * reasons given instead (FR-COA-02). Officials see a period only once it is shared.
   */
  async review(user: AuthUser, coachId: string, now = new Date(), period?: Period) {
    const access = await coachAccess(this.db, this.policy, user, 'coach_dev.view', coachId);
    const rows = await this.summaries(coachId, access.own ? null : now, period);
    const groups = new Map<string, { descriptive?: SummaryRow; index?: SummaryRow }>();
    for (const r of rows) {
      const k = `${r.periodEnd}:${r.sportId}`;
      groups.set(k, { ...groups.get(k), [r.kind]: r });
    }
    const notes = await this.db
      .select({
        id: s.coachNotes.id,
        periodEnd: s.coachNotes.periodEnd,
        text: s.coachNotes.text,
        createdAt: s.coachNotes.createdAt,
      })
      .from(s.coachNotes)
      .where(
        and(
          eq(s.coachNotes.coachId, coachId),
          sql`${s.coachNotes.deletedAt} is null`,
          period ? between(s.coachNotes.periodEnd, period.from, period.to) : undefined,
        ),
      )
      .orderBy(desc(s.coachNotes.createdAt));
    const view = (r: SummaryRow | undefined) => {
      if (!r) return null;
      const c = ctx(r);
      const hidden = (c.insufficientReasons ?? []).length > 0;
      return {
        estimate: hidden ? null : r.estimate,
        lower: hidden ? null : r.lower,
        upper: hidden ? null : r.upper,
        probabilityAbove: hidden ? null : r.probabilityAbove,
        category: r.category,
        influenceFlipped: !!c.influenceFlipped,
      };
    };
    const periods = [...groups.values()].map(({ descriptive, index }) => {
      const base = (descriptive ?? index)!;
      const c = ctx(base);
      const reasons = (c.insufficientReasons ?? []) as ('few_athletes' | 'short_exposure')[];
      return {
        periodEnd: base.periodEnd,
        sportId: base.sportId,
        sportName: base.sportName,
        sportNameHi: base.sportNameHi,
        shown: reasons.length === 0,
        insufficientReasons: reasons,
        nAthletes: base.nAthletes,
        exposureMonths: base.exposureMonths,
        retention: base.retention,
        attendance: base.attendance,
        context: {
          athletes: Number(c.athletes ?? 0),
          baselineMean: (c.baseline as { mean: number | null } | undefined)?.mean ?? null,
          shareBelowAverage:
            (c.baseline as { shareBelowAverage: number | null } | undefined)?.shareBelowAverage ?? null,
          ageMean: (c.age as { mean: number | null } | undefined)?.mean ?? null,
          ageMin: (c.age as { min: number | null } | undefined)?.min ?? null,
          ageMax: (c.age as { max: number | null } | undefined)?.max ?? null,
          facilityIndex: (c.facilityIndex as number | null | undefined) ?? null,
          groupSize: (c.groupSize as number | null | undefined) ?? null,
          windowStart: String(c.windowStart ?? ''),
        },
        descriptive: view(descriptive),
        index: view(index),
        modelVersion: base.modelVersion,
        sharedAt: base.sharedAt ? asDate(base.sharedAt) : null,
        shared: !!base.sharedAt && asDate(base.sharedAt) <= now,
      };
    });
    return { coachId, own: access.own, periods, notes };
  }

  /** The coach shares a period's review before the notes window ends (FR-COA-03). */
  async share(user: AuthUser, coachId: string, periodEnd: string, now = new Date()) {
    const access = await coachAccess(this.db, this.policy, user, 'coach_dev.self', coachId);
    if (!access.own) throw new ForbiddenError();
    const updated = await this.db
      .update(s.coachSummaries)
      .set({ sharedAt: now, updatedAt: now })
      .where(
        and(
          eq(s.coachSummaries.coachId, coachId),
          eq(s.coachSummaries.periodEnd, periodEnd),
          gt(s.coachSummaries.sharedAt, now),
        ),
      )
      .returning({ id: s.coachSummaries.id });
    return { shared: updated.length };
  }

  private async latestPeriod(): Promise<string | null> {
    const [row] = await this.db
      .select({ periodEnd: sql<string>`max(${s.coachSummaries.periodEnd})::text` })
      .from(s.coachSummaries);
    return row?.periodEnd ?? null;
  }

  /**
   * Funnel plot for officials (FR-COA-05): each coach's adjusted mean progress against their number of
   * athletes, with control limits. Ordered by squad size, never by result: there is no ranked list.
   */
  async funnel(user: AuthUser, q: { periodEnd?: string; sportId?: string }, now = new Date()) {
    const rule = await this.policy.require(user, 'coach_dev.view');
    if (rule === 'own_only' || rule === 'own')
      throw new ForbiddenError('Coaches see their own position only');
    const periodEnd = q.periodEnd ?? (await this.latestPeriod());
    const settings = await this.config.get<ReviewSettings>('coaching.review');
    if (!periodEnd) return { periodEnd: null, points: [], limits: [], counts: emptyCounts() };
    const scope = await this.policy.coachFilter(user, 'coach_dev.view');
    const rows = await this.db
      .select({
        coachId: s.coaches.id,
        humanId: s.coaches.humanId,
        nameEn: s.coaches.nameEn,
        nameHi: s.coaches.nameHi,
        sportId: s.coachSummaries.sportId,
        sportName: s.sports.name,
        sportNameHi: s.sports.nameHi,
        n: s.coachSummaries.nAthletes,
        estimate: s.coachSummaries.estimate,
        lower: s.coachSummaries.lower,
        upper: s.coachSummaries.upper,
        category: s.coachSummaries.category,
        context: s.coachSummaries.context,
      })
      .from(s.coachSummaries)
      .innerJoin(s.coaches, eq(s.coaches.id, s.coachSummaries.coachId))
      .leftJoin(s.sports, eq(s.sports.id, s.coachSummaries.sportId))
      .where(
        and(
          eq(s.coachSummaries.periodEnd, periodEnd),
          eq(s.coachSummaries.kind, 'index'),
          lte(s.coachSummaries.sharedAt, now),
          q.sportId ? eq(s.coachSummaries.sportId, q.sportId) : undefined,
          scope,
        ),
      )
      .orderBy(asc(s.coachSummaries.nAthletes), asc(s.coaches.nameEn));
    const counts = emptyCounts();
    for (const r of rows) counts[r.category]++;
    const shown = rows.filter((r) => r.category !== 'insufficient');
    const sigma = shown
      .map((r) => (r.context as { model?: ModelInfo }).model?.sigma)
      .find((x) => x !== undefined);
    const points = shown.map((r) => ({
      coachId: r.coachId,
      humanId: r.humanId,
      nameEn: r.nameEn,
      nameHi: r.nameHi,
      sportId: r.sportId,
      sportName: r.sportName,
      sportNameHi: r.sportNameHi,
      n: r.n,
      y: Number((r.context as { adjustedMean?: number }).adjustedMean ?? 0),
      estimate: r.estimate,
      lower: r.lower,
      upper: r.upper,
      category: r.category,
    }));
    return {
      periodEnd,
      points,
      limits: limitsFor(points, sigma, settings.funnelLevels),
      counts,
    };
  }

  /**
   * A coach's own position against an anonymous distribution (FR-COA-05): the other points carry no
   * names or ids, and every coach with enough data in the state is included so nobody can be singled out.
   */
  async selfPosition(user: AuthUser, coachId: string) {
    const access = await coachAccess(this.db, this.policy, user, 'coach_dev.view', coachId);
    const settings = await this.config.get<ReviewSettings>('coaching.review');
    const periodEnd = await this.latestPeriod();
    if (!periodEnd) return { periodEnd: null, own: [], others: [], limits: [] };
    const rows = await this.db
      .select({
        coachId: s.coachSummaries.coachId,
        sportId: s.coachSummaries.sportId,
        sportName: s.sports.name,
        sportNameHi: s.sports.nameHi,
        n: s.coachSummaries.nAthletes,
        estimate: s.coachSummaries.estimate,
        lower: s.coachSummaries.lower,
        upper: s.coachSummaries.upper,
        category: s.coachSummaries.category,
        context: s.coachSummaries.context,
      })
      .from(s.coachSummaries)
      .leftJoin(s.sports, eq(s.sports.id, s.coachSummaries.sportId))
      .where(and(eq(s.coachSummaries.periodEnd, periodEnd), eq(s.coachSummaries.kind, 'index')));
    const y = (r: (typeof rows)[number]) =>
      Number((r.context as { adjustedMean?: number }).adjustedMean ?? 0);
    const sufficient = rows.filter((r) => r.category !== 'insufficient');
    const own = rows
      .filter((r) => r.coachId === access.coachId)
      .map((r) => ({
        sportId: r.sportId,
        sportName: r.sportName,
        sportNameHi: r.sportNameHi,
        n: r.n,
        y: r.category === 'insufficient' ? null : y(r),
        estimate: r.category === 'insufficient' ? null : r.estimate,
        lower: r.category === 'insufficient' ? null : r.lower,
        upper: r.category === 'insufficient' ? null : r.upper,
        category: r.category,
      }));
    const others = sufficient
      .filter((r) => r.coachId !== access.coachId)
      .map((r) => ({ n: r.n, y: y(r) }))
      .sort((a, b) => a.n - b.n || a.y - b.y);
    const sigma = sufficient
      .map((r) => (r.context as { model?: ModelInfo }).model?.sigma)
      .find((x) => x !== undefined);
    return {
      periodEnd,
      own,
      others,
      limits: limitsFor([...others, ...own.filter((o) => o.y !== null)], sigma, settings.funnelLevels),
    };
  }

  /** Historical charts: the index over periods and the mean metric scores of the coach's athletes. */
  async history(user: AuthUser, coachId: string, now = new Date()) {
    const access = await coachAccess(this.db, this.policy, user, 'coach_dev.view', coachId);
    const rows = (await this.summaries(coachId, access.own ? null : now)).filter((r) => r.kind === 'index');
    const index = rows
      .map((r) => ({
        periodEnd: r.periodEnd,
        sportId: r.sportId,
        sportName: r.sportName,
        sportNameHi: r.sportNameHi,
        estimate: r.category === 'insufficient' ? null : r.estimate,
        lower: r.category === 'insufficient' ? null : r.lower,
        upper: r.category === 'insufficient' ? null : r.upper,
        category: r.category,
      }))
      .reverse();
    const metrics = await rowsOf<{
      code: string;
      nameEn: string;
      nameHi: string;
      asOf: string;
      mean: number;
      n: number;
    }>(
      this.db,
      sql`select m.metric_code code, d.name_en "nameEn", d.name_hi "nameHi", m.as_of::text "asOf",
          avg(m.score)::float8 mean, count(distinct m.athlete_id)::int n
        from metric_scores m
        join metric_definitions d on d.code = m.metric_code
        where m.score is not null and m.deleted_at is null and exists (
          select 1 from enrolments e
          join squad_coaches sc on sc.squad_id = e.squad_id and sc.deleted_at is null
            and sc.valid_from <= m.as_of and (sc.valid_to is null or sc.valid_to >= m.as_of)
          where e.athlete_id = m.athlete_id and e.deleted_at is null and sc.coach_id = ${coachId}
            and e.start_on <= m.as_of and (e.end_on is null or e.end_on >= m.as_of))
        group by 1, 2, 3, 4, d.display_order
        order by d.display_order, 4`,
    );
    return { index, metrics };
  }

  /** Coaches in scope whose latest shared index has this category (coach search filter for officials). */
  async coachIdsWithCategory(user: AuthUser, category: CoachCategory, now = new Date()): Promise<string[]> {
    const rule = await this.policy.require(user, 'coach_dev.view');
    if (rule === 'own_only' || rule === 'own') throw new ForbiddenError();
    const periodEnd = await this.latestPeriod();
    if (!periodEnd) return [];
    const rows = await this.db
      .selectDistinct({ id: s.coachSummaries.coachId })
      .from(s.coachSummaries)
      .where(
        and(
          eq(s.coachSummaries.periodEnd, periodEnd),
          eq(s.coachSummaries.kind, 'index'),
          eq(s.coachSummaries.category, category),
          lte(s.coachSummaries.sharedAt, now),
        ),
      );
    return rows.map((r) => r.id);
  }

  /** Validates a period that exists, for notes and plans. */
  async assertPeriod(periodEnd: string) {
    const [row] = await this.db
      .select({ id: s.coachSummaries.id })
      .from(s.coachSummaries)
      .where(eq(s.coachSummaries.periodEnd, periodEnd))
      .limit(1);
    if (!row) throw new RuleViolationError('unknown_period', 'No review for this period', []);
  }
}

const emptyCounts = (): Record<CoachCategory, number> => ({
  above: 0,
  as_expected: 0,
  below: 0,
  insufficient: 0,
});

function limitsFor(points: { n: number }[], sigma: number | undefined, levels: number[]) {
  if (!points.length || sigma === undefined) return [];
  const ns = points.map((p) => p.n);
  return funnelLimits(0, sigma, Math.min(...ns), Math.max(...ns), levels).map((l) => ({
    n: l.n,
    bands: levels.map((level) => ({ level, ...l.limits[String(level)]! })),
  }));
}
