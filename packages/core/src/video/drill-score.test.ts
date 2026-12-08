import { describe, expect, it } from 'vitest';
import { drillValue, scoreDrill } from './drill-score';
import { drillLandmarks, drillPoint, type DrillCondition, type DrillRule } from './drill-rule';
import type { Landmark } from './pose';

const above: DrillCondition = {
  measure: 'vertical',
  a: 'left.wrist',
  b: 'left.shoulder',
  compare: 'atLeast',
  value: 10,
};
const rule: DrillRule = {
  version: 1,
  mode: 'cycle',
  ready: { match: 'all', conditions: [{ ...above, compare: 'below', value: 0 }] },
  steps: [{ match: 'all', conditions: [above], holdMs: 1000 }],
};
function pose(up: boolean) {
  const frame: Landmark[] = [];
  frame[11] = { x: 0.5, y: 0.5 };
  frame[15] = { x: 0.5, y: up ? 0.3 : 0.7 };
  return frame;
}
const up = pose(true),
  down = pose(false);
describe('custom timed drills', () => {
  it('scores exact time boundaries, explains a short hold, and rescales the same evidence for a new rule', () => {
    const frames = [down, up, up, up, down, up, up, down];
    const result = scoreDrill(rule, frames, 2, 1);
    expect(result.attempts.map((a) => [a.status, a.holdsMs[0]])).toEqual([
      ['counted', 1000],
      ['missed', 500],
    ]);
    expect(scoreDrill({ ...rule, steps: [{ ...rule.steps[0]!, holdMs: 500 }] }, frames, 2, 1).count).toBe(2);
  });
  it('never connects holds across a tracking gap or counts two halves as one attempt', () => {
    const result = scoreDrill(rule, [down, up, null, up, up, down], 2, 1);
    expect(result.count).toBe(0);
    expect(result.attempts[0]?.status).toBe('unclear');
    expect(result.unseenFrames).toBe(1);
  });
  it('can measure a static hold without a return movement', () => {
    expect(scoreDrill({ ...rule, mode: 'hold' }, [down, up, up, up], 2, 1).count).toBe(1);
    expect(scoreDrill({ ...rule, mode: 'hold' }, [down, up, up, up, null, up, up, up], 2, 1).count).toBe(1);
  });
  it('uses the first observed attempt as the set clock and includes a rep finished exactly at the deadline', () => {
    const r: DrillRule = {
      ...rule,
      steps: [{ ...rule.steps[0]!, holdMs: 0 }],
      goal: { repetitions: 2, withinMs: 1500 },
    };
    const frames = [down, up, down, up, down];
    expect(scoreDrill(r, frames, 2, 1).goal).toMatchObject({ status: 'met', count: 2, elapsedMs: 1500 });
    expect(scoreDrill({ ...r, goal: { repetitions: 2, withinMs: 1499 } }, frames, 2, 1).goal).toMatchObject({
      status: 'missed',
      count: 1,
    });
    expect(scoreDrill(r, frames.slice(0, 3), 2, 1).goal?.status).toBe('unfinished');
    expect(scoreDrill(r, [down, up, null, up, down], 2, 1).goal?.status).toBe('unclear');
  });
  it('requires every ordered step before the return and reports an unfinished clip', () => {
    const left = { ...above, measure: 'horizontal' as const, compare: 'below' as const, value: -10 };
    const movement: DrillRule = {
      ...rule,
      steps: [
        { ...rule.steps[0]!, holdMs: 0 },
        { match: 'all', conditions: [above, left], holdMs: 0 },
      ],
    };
    const leftUp = pose(true);
    leftUp[15]!.x = 0.2;
    const scored = scoreDrill(movement, [down, up, down, up, leftUp, down, up], 10, 1);
    expect(scored.attempts.map((a) => a.status)).toEqual(['missed', 'counted', 'unfinished']);
  });
  it('uses frame geometry for angles and treats occluded or collapsed joints as unknown', () => {
    const points = new Set([0, ...Object.values(drillLandmarks).flat()]);
    expect(points.size).toBe(33);
    expect(drillPoint.safeParse('left.indexFinger').success).toBe(true);
    expect(drillPoint.safeParse('rightXeye').success).toBe(false);
    const angle: DrillCondition = {
      measure: 'angle',
      a: 'shoulder',
      b: 'elbow',
      c: 'wrist',
      compare: 'below',
      value: 110,
    };
    const frame: Landmark[] = [];
    frame[11] = { x: 0.5, y: 0.25 };
    frame[13] = { x: 0.5, y: 0.5 };
    frame[15] = { x: 0.625, y: 0.75 };
    expect(drillValue(angle, frame, 2)).toBeCloseTo(135);
    frame[15]!.visibility = 0.1;
    expect(drillValue(angle, frame, 2)).toBeNull();
    frame[15] = { ...frame[13]! };
    expect(drillValue(angle, frame, 2)).toBeNull();
  });
});
