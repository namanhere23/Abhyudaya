import { addDays, daysBetween, isoDate } from '../time';

/** A goal's measurable shape (PRD FR-COA goals and the brief's development roadmap). */
export interface GoalShape {
  baselineValue: number | null;
  targetValue: number | null;
  direction: 'higher' | 'lower' | null;
  startOn: string;
  targetDate: string;
}

export interface GoalProgress {
  current: number | null;
  /** Share of the way from baseline to target, 0–100; null without a baseline or current value. */
  percent: number | null;
  /** Share of the time from start to target date that has passed, 0–100. */
  expectedPercent: number;
  achieved: boolean;
  /** Progress is no more than `tolerance` points behind elapsed time (or the goal is achieved). */
  onSchedule: boolean | null;
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number) => Math.min(100, Math.max(0, v));

const meets = (value: number, target: number, direction: 'higher' | 'lower' | null) =>
  direction === 'lower' ? value <= target : value >= target;

/** Progress of a goal from its latest value; the same maths on the server, web and phone. */
export function goalProgress(
  g: GoalShape,
  current: number | null,
  today: string,
  tolerance = 15,
): GoalProgress {
  const span = Math.max(1, daysBetween(g.startOn, g.targetDate));
  const expectedPercent = round1(clamp((daysBetween(g.startOn, today) / span) * 100));
  if (current === null || g.targetValue === null)
    return { current, percent: null, expectedPercent, achieved: false, onSchedule: null };
  const achieved = meets(current, g.targetValue, g.direction);
  if (g.baselineValue === null || g.baselineValue === g.targetValue)
    return {
      current,
      percent: achieved ? 100 : null,
      expectedPercent,
      achieved,
      onSchedule: achieved ? true : null,
    };
  const percent = round1(clamp(((current - g.baselineValue) / (g.targetValue - g.baselineValue)) * 100));
  return {
    current,
    percent,
    expectedPercent,
    achieved,
    onSchedule: achieved || percent >= expectedPercent - tolerance,
  };
}

export interface LadderLevel {
  level: string;
  order: number;
  value: number;
}

export interface SuggestedMilestone {
  /** A benchmark level code, or 'target' for the goal itself. */
  level: string;
  targetValue: number;
  dueOn: string;
}

/**
 * Roadmap milestones: every benchmark level strictly between the baseline and the target, then the
 * target; each due in proportion to how far along the way it lies.
 */
export function suggestMilestones(ladder: readonly LadderLevel[], g: GoalShape): SuggestedMilestone[] {
  if (g.targetValue === null) return [];
  const last = { level: 'target', targetValue: g.targetValue, dueOn: g.targetDate };
  if (g.baselineValue === null || g.baselineValue === g.targetValue) return [last];
  const base = g.baselineValue;
  const span = g.targetValue - base;
  const days = daysBetween(g.startOn, g.targetDate);
  const between = ladder
    .map((l) => ({ l, f: (l.value - base) / span }))
    .filter((x) => x.f > 0 && x.f < 1)
    .sort((a, b) => a.f - b.f);
  return [
    ...between.map(({ l, f }) => ({
      level: l.level,
      targetValue: l.value,
      dueOn: isoDate(addDays(g.startOn, Math.round(days * f))),
    })),
    last,
  ];
}
