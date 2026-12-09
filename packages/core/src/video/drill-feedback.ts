import type { DrillCondition, DrillRule } from './drill-rule';
import { drillValue, type DrillAttempt } from './drill-score';
import type { Landmark } from './pose';

/** Find the closest visible frame for the first missed position and its limiting measurement. */
export function missedPosition(
  rule: DrillRule,
  attempt: DrillAttempt,
  frames: readonly (readonly Landmark[] | null)[],
  aspect: number,
) {
  if (attempt.status !== 'missed') return null;
  const step = rule.steps[attempt.stepsMet];
  if (!step) return null;
  let best: { frame: number; condition: DrillCondition; actual: number; difference: number } | null = null;
  for (let frame = attempt.first; frame <= attempt.last; frame++) {
    const differences = step.conditions.flatMap((condition) => {
      const actual = drillValue(condition, frames[frame] ?? null, aspect);
      if (actual === null) return [];
      const below = condition.compare === 'below' || condition.compare === 'atMost';
      const deviation = below ? actual - condition.value : condition.value - actual;
      return [
        {
          frame,
          condition,
          actual,
          difference: Math.max(0, deviation) / (condition.measure === 'angle' ? 180 : 100),
        },
      ];
    });
    if (!differences.length || (step.match === 'all' && differences.length !== step.conditions.length))
      continue;
    differences.sort((a, b) => a.difference - b.difference);
    const limiting = step.match === 'all' ? differences.at(-1)! : differences[0]!;
    if (best === null || limiting.difference < best.difference) best = limiting;
  }
  return best;
}
