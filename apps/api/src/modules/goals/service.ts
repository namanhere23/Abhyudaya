import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import {
  goalProgress,
  istToday,
  suggestMilestones,
  uuidv7,
  type GoalShape,
  type LadderLevel,
  type SuggestedMilestone,
} from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import { NotFoundError, PreconditionFailedError, RuleViolationError } from '../../lib/errors';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConfigService } from '../config/service';
import type { AnalyticsService } from '../analytics/service';
import type { BenchmarkPolicy } from '../analytics/benchmarks';

const VIEW = 'goals.view';
const MANAGE = 'goals.manage';

type GoalRow = typeof s.goals.$inferSelect;
type Overview = Awaited<ReturnType<AnalyticsService['overview']>>;

export interface GoalInput {
  kind: 'test' | 'metric' | 'custom';
  titleEn: string;
  titleHi?: string | null;
  testCode?: string | null;
  metricCode?: string | null;
  targetValue?: number | null;
  startOn?: string;
  targetDate: string;
  notes?: string | null;
  /** Omit to take the milestones suggested from the benchmark ladder. */
  milestones?: { titleEn: string; titleHi?: string | null; targetValue: number | null; dueOn: string }[];
}

export interface GoalPatch {
  version: number;
  status?: 'active' | 'achieved' | 'missed' | 'cancelled';
  titleEn?: string;
  titleHi?: string | null;
  targetValue?: number | null;
  targetDate?: string;
  notes?: string | null;
}

/** What a goal measures, where its numbers come from, and the ladder its milestones are drawn from. */
interface Measure {
  unit: string | null;
  direction: 'higher' | 'lower' | null;
  current: number | null;
  ladder: LadderLevel[];
}

/**
 * Goals and the development roadmap (P11, the brief's goals and roadmap): goals linked to a test or metric
 * with a target and date, milestones from the benchmark ladder, and progress from the latest results.
 * Coaches set goals; an athlete may propose one, which the coach then accepts.
 */
export class GoalsService {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
    private readonly config: ConfigService,
    private readonly analytics: AnalyticsService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Goals with progress and milestones, and the roadmap timeline across them. */
  async list(user: AuthUser, athleteId: string) {
    await this.policy.assertAthlete(user, VIEW, athleteId);
    const rows = await this.db
      .select()
      .from(s.goals)
      .where(and(eq(s.goals.athleteId, athleteId), isNull(s.goals.deletedAt)))
      .orderBy(asc(s.goals.targetDate));
    const overview = await this.overviewFor(user, athleteId);
    const milestones = rows.length
      ? await this.db
          .select()
          .from(s.goalMilestones)
          .where(
            inArray(
              s.goalMilestones.goalId,
              rows.map((r) => r.id),
            ),
          )
          .orderBy(asc(s.goalMilestones.dueOn), asc(s.goalMilestones.sortOrder))
      : [];
    const tolerance = await this.tolerance();
    const today = istToday(this.now());
    const goals = rows.map((g) => {
      const current = this.measure(g, overview).current;
      const progress = goalProgress(g as GoalShape, current, today, tolerance);
      const own = milestones.filter((m) => m.goalId === g.id);
      return {
        ...this.view(g),
        progress,
        milestones: own.map((m) => ({
          id: m.id,
          titleEn: m.titleEn,
          titleHi: m.titleHi,
          targetValue: m.targetValue,
          dueOn: m.dueOn,
          reached:
            m.achievedOn !== null ||
            (current !== null &&
              m.targetValue !== null &&
              (g.direction === 'lower' ? current <= m.targetValue : current >= m.targetValue)),
        })),
      };
    });
    const timeline = goals
      .filter((g) => g.status === 'active' || g.status === 'proposed' || g.status === 'achieved')
      .flatMap((g) =>
        g.milestones.map((m) => ({
          goalId: g.id,
          goalTitleEn: g.titleEn,
          goalTitleHi: g.titleHi,
          milestoneId: m.id,
          titleEn: m.titleEn,
          titleHi: m.titleHi,
          targetValue: m.targetValue,
          unit: g.unit,
          dueOn: m.dueOn,
          reached: m.reached,
          overdue: !m.reached && m.dueOn < today,
        })),
      )
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
    return { goals, timeline };
  }

  /** Baseline, unit and suggested milestones for a goal before it is saved (the add-goal dialog). */
  async preview(user: AuthUser, athleteId: string, input: GoalInput) {
    await this.policy.assertAthlete(user, MANAGE, athleteId);
    const overview = await this.overviewFor(user, athleteId);
    const m = await this.measureFor(input, overview);
    const shape = this.shape(input, m);
    return {
      baselineValue: shape.baselineValue,
      unit: m.unit,
      direction: m.direction,
      ladder: m.ladder,
      milestones: await this.suggested(input, m, shape),
    };
  }

  async create(user: AuthUser, athleteId: string, input: GoalInput) {
    await this.policy.assertAthlete(user, MANAGE, athleteId);
    const overview = await this.overviewFor(user, athleteId);
    const m = await this.measureFor(input, overview);
    const shape = this.shape(input, m);
    if (shape.startOn > shape.targetDate)
      throw new RuleViolationError('target_before_start', 'The target date is before the start date.');
    const proposed = user.role === 'athlete' || user.role === 'guardian';
    const id = uuidv7();
    const milestones = input.milestones ?? (await this.suggested(input, m, shape));
    await this.db.transaction(async (tx) => {
      await tx.insert(s.goals).values({
        id,
        athleteId,
        kind: input.kind,
        titleEn: input.titleEn,
        titleHi: input.titleHi ?? null,
        testCode: input.kind === 'test' ? input.testCode! : null,
        metricCode: input.kind === 'metric' ? input.metricCode! : null,
        baselineValue: shape.baselineValue,
        targetValue: shape.targetValue,
        unit: m.unit,
        direction: m.direction,
        startOn: shape.startOn,
        targetDate: shape.targetDate,
        status: proposed ? 'proposed' : 'active',
        proposedByAthlete: proposed,
        createdBy: user.userId,
        notes: input.notes ?? null,
      });
      if (milestones.length)
        await tx.insert(s.goalMilestones).values(
          milestones.map((x, i) => ({
            goalId: id,
            titleEn: x.titleEn,
            titleHi: x.titleHi ?? null,
            targetValue: x.targetValue,
            dueOn: x.dueOn,
            sortOrder: i,
          })),
        );
    });
    return this.one(user, athleteId, id);
  }

  async update(user: AuthUser, goalId: string, patch: GoalPatch) {
    const [g] = await this.db
      .select()
      .from(s.goals)
      .where(and(eq(s.goals.id, goalId), isNull(s.goals.deletedAt)));
    if (!g) throw new NotFoundError('Goal');
    await this.policy.assertAthlete(user, MANAGE, g.athleteId);
    if (g.version !== patch.version) throw new PreconditionFailedError();
    const self = user.role === 'athlete' || user.role === 'guardian';
    if (self) {
      // An athlete edits or withdraws their own proposal; accepting and closing goals is the coach's.
      if (g.status !== 'proposed' || !g.proposedByAthlete)
        throw new RuleViolationError('coach_only', 'Only the coach changes an accepted goal.');
      if (patch.status && patch.status !== 'cancelled')
        throw new RuleViolationError('coach_only', 'Only the coach accepts or closes a goal.');
    }
    const status = patch.status ?? g.status;
    const today = istToday(this.now());
    await this.db
      .update(s.goals)
      .set({
        status,
        achievedOn: status === 'achieved' ? (g.achievedOn ?? today) : null,
        titleEn: patch.titleEn ?? g.titleEn,
        titleHi: patch.titleHi === undefined ? g.titleHi : patch.titleHi,
        targetValue: patch.targetValue === undefined ? g.targetValue : patch.targetValue,
        targetDate: patch.targetDate ?? g.targetDate,
        notes: patch.notes === undefined ? g.notes : patch.notes,
        version: g.version + 1,
        updatedAt: this.now(),
      })
      .where(eq(s.goals.id, goalId));
    return this.one(user, g.athleteId, goalId);
  }

  private async one(user: AuthUser, athleteId: string, goalId: string) {
    const { goals } = await this.list(user, athleteId);
    return goals.find((g) => g.id === goalId)!;
  }

  private view(g: GoalRow) {
    return {
      id: g.id,
      athleteId: g.athleteId,
      kind: g.kind,
      titleEn: g.titleEn,
      titleHi: g.titleHi,
      testCode: g.testCode,
      metricCode: g.metricCode,
      baselineValue: g.baselineValue,
      targetValue: g.targetValue,
      unit: g.unit,
      direction: g.direction,
      startOn: g.startOn,
      targetDate: g.targetDate,
      status: g.status,
      achievedOn: g.achievedOn,
      proposedByAthlete: g.proposedByAthlete,
      notes: g.notes,
      version: g.version,
    };
  }

  /** The analytics behind progress; without it (no grant) progress is simply unknown. */
  private async overviewFor(user: AuthUser, athleteId: string): Promise<Overview | null> {
    if (!(await this.policy.ruleFor(user.role, 'analytics.view'))) return null;
    return this.analytics.overview(user, athleteId);
  }

  private measure(g: Pick<GoalRow, 'kind' | 'testCode' | 'metricCode'>, o: Overview | null): Measure {
    if (g.kind === 'test' && g.testCode) {
      const t = o?.tests.find((x) => x.testCode === g.testCode);
      return {
        unit: t?.unit ?? null,
        direction: t?.direction ?? null,
        current: t?.value ?? null,
        ladder: (t?.gap?.levels ?? []).map((l) => ({ level: l.level, order: l.order, value: l.value })),
      };
    }
    if (g.kind === 'metric' && g.metricCode) {
      const m = o?.metrics.find((x) => x.code === g.metricCode);
      return { unit: 'points', direction: 'higher', current: m?.score ?? null, ladder: [] };
    }
    return { unit: null, direction: null, current: null, ladder: [] };
  }

  private async measureFor(input: GoalInput, o: Overview | null): Promise<Measure> {
    if (input.kind === 'test') {
      if (!input.testCode) throw new RuleViolationError('test_required', 'Choose the test this goal is for.');
      const m = this.measure({ kind: 'test', testCode: input.testCode, metricCode: null }, o);
      if (m.unit) return m;
      // Never measured yet: take the unit and direction from the current test version.
      const [tv] = await this.db
        .select({ unit: s.testVersions.unit, direction: s.testVersions.direction })
        .from(s.testVersions)
        .where(eq(s.testVersions.testCode, input.testCode))
        .orderBy(desc(s.testVersions.version))
        .limit(1);
      if (!tv) throw new RuleViolationError('unknown_test', `No test ${input.testCode}.`);
      return { ...m, unit: tv.unit, direction: tv.direction };
    }
    if (input.kind === 'metric') {
      if (!input.metricCode)
        throw new RuleViolationError('metric_required', 'Choose the metric this goal is for.');
      const [d] = await this.db
        .select({ code: s.metricDefinitions.code })
        .from(s.metricDefinitions)
        .where(eq(s.metricDefinitions.code, input.metricCode));
      if (!d) throw new RuleViolationError('unknown_metric', `No metric ${input.metricCode}.`);
      const m = this.measure({ kind: 'metric', testCode: null, metricCode: input.metricCode }, o);
      const policy = await this.config.get<BenchmarkPolicy>('benchmarks.policy');
      return {
        ...m,
        ladder: policy.metricLevels.map((l) => ({ level: l.level, order: l.order, value: l.score })),
      };
    }
    return { unit: null, direction: null, current: null, ladder: [] };
  }

  private shape(input: GoalInput, m: Measure): GoalShape {
    if (input.kind !== 'custom' && (input.targetValue === null || input.targetValue === undefined))
      throw new RuleViolationError('target_required', 'Set the target value.');
    return {
      baselineValue: m.current,
      targetValue: input.kind === 'custom' ? null : input.targetValue!,
      direction: m.direction,
      startOn: input.startOn ?? istToday(this.now()),
      targetDate: input.targetDate,
    };
  }

  /** Milestone titles for benchmark levels come from config, in both languages. */
  private async suggested(input: GoalInput, m: Measure, shape: GoalShape) {
    const titles =
      await this.config.get<Record<string, { en: string; hi: string }>>('goals.milestone_titles');
    return suggestMilestones(m.ladder, shape).map((x: SuggestedMilestone) => ({
      level: x.level,
      titleEn: x.level === 'target' ? input.titleEn : (titles[x.level]?.en ?? x.level),
      titleHi: x.level === 'target' ? (input.titleHi ?? null) : (titles[x.level]?.hi ?? null),
      targetValue: x.targetValue,
      dueOn: x.dueOn,
    }));
  }

  private async tolerance(): Promise<number> {
    return this.config.get<number>('goals.schedule_tolerance');
  }
}
