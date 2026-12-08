import { drillLandmarks, type DrillCondition, type DrillPose, type DrillRule } from './drill-rule';
import type { Landmark } from './pose';
import { jointAngle } from './reps';

type Frame = readonly Landmark[] | null;
function point(frame: Frame, name: string, side: 0 | 1) {
  if (!frame) return undefined;
  if (name === 'nose') return frame[0];
  const [a, b] = name.split('.');
  return frame[drillLandmarks[(b ?? a) as keyof typeof drillLandmarks][b ? (a === 'left' ? 0 : 1) : side]];
}
/** Angles are corrected for aspect ratio. Position differences use percentages of the frame. */
export function drillValue(condition: DrillCondition, frame: Frame, aspect: number): number | null {
  const { a, b, c, measure } = condition;
  const names = measure === 'angle' ? [a, b, c!] : [a, b];
  const sides = ([0, 1] as const).map((side) => names.map((name) => point(frame, name, side)));
  const visibility = (points: (typeof sides)[number]) =>
    Math.min(...points.map((p) => (p ? (p.visibility ?? 1) : 0)));
  const points = visibility(sides[0]!) >= visibility(sides[1]!) ? sides[0]! : sides[1]!;
  if (visibility(points) < 0.5) return null;
  const [one, two, three] = points.map((p) => ({ x: p!.x * aspect, y: p!.y }));
  const dx = one!.x - two!.x,
    dy = two!.y - one!.y;
  if (measure === 'horizontal') return (100 * dx) / aspect;
  if (measure === 'vertical') return 100 * dy;
  if (measure === 'distance') return 100 * Math.hypot(dx, dy);
  if (Math.hypot(dx, dy) < 1e-8 || Math.hypot(three!.x - two!.x, three!.y - two!.y) < 1e-8) return null;
  return jointAngle(one!, two!, three!);
}
function matches(pose: DrillPose, frame: Frame, aspect: number): boolean | null {
  const flags = pose.conditions.map((c) => {
    const v = drillValue(c, frame, aspect);
    if (v === null) return null;
    switch (c.compare) {
      case 'above':
        return v > c.value;
      case 'atLeast':
        return v >= c.value;
      case 'below':
        return v < c.value;
      case 'atMost':
        return v <= c.value;
    }
  });
  if (pose.match === 'any' && flags.includes(true)) return true;
  if (pose.match === 'all' && flags.includes(false)) return false;
  return flags.includes(null) ? null : pose.match === 'all';
}
export interface DrillAttempt {
  first: number;
  last: number;
  keyFrame: number;
  status: 'counted' | 'missed' | 'unclear' | 'unfinished';
  holdsMs: number[];
  stepsMet: number;
}
export type SetResult = {
  status: 'met' | 'missed' | 'unfinished' | 'unclear';
  count: number;
  target: number;
  elapsedMs: number | null;
  startFrame: number | null;
  endFrame: number | null;
};
function setResult(
  rule: DrillRule,
  attempts: readonly DrillAttempt[],
  unseen: readonly number[],
  frames: number,
  fps: number,
): SetResult | null {
  if (!rule.goal) return null;
  const { repetitions: target, withinMs } = rule.goal;
  const start = attempts[0]?.first;
  if (start === undefined)
    return {
      status: unseen.length ? 'unclear' : 'unfinished',
      count: 0,
      target,
      elapsedMs: null,
      startFrame: null,
      endFrame: null,
    };
  const deadline = withinMs === undefined ? Infinity : start + (withinMs * fps) / 1000;
  // A held pose qualifies when its continuous hold reaches the required time. A cycle must first return.
  const completed = attempts
    .filter((a) => a.status === 'counted')
    .map((a) => (rule.mode === 'hold' ? a.keyFrame : a.last))
    .filter((f) => f <= deadline);
  const metAt = completed[target - 1];
  const last = Math.max(start, frames - 1);
  const end = metAt ?? Math.min(deadline, last);
  const status =
    metAt !== undefined
      ? 'met'
      : unseen.some((i) => i >= start && i <= end)
        ? 'unclear'
        : last >= deadline
          ? 'missed'
          : 'unfinished';
  return {
    status,
    count: completed.length,
    target,
    elapsedMs: Math.round(((end - start) * 1000) / fps),
    startFrame: start,
    endFrame: Math.floor(end),
  };
}
/** Samples span (last - first) / fps seconds. A single frame cannot prove any positive hold. */
export function scoreDrill(rule: DrillRule, frames: readonly Frame[], fps: number, aspect: number) {
  if (!Number.isFinite(fps) || fps <= 0 || !Number.isFinite(aspect) || aspect <= 0)
    throw new RangeError('Invalid sampling geometry');
  const attempts: DrillAttempt[] = [];
  const unseen: number[] = [];
  let armed = false,
    awaitingHoldRelease = false,
    active: DrillAttempt | null = null,
    since = -1;
  const fresh = (i: number): DrillAttempt => ({
    first: i,
    last: i,
    keyFrame: i,
    status: 'unfinished',
    holdsMs: rule.steps.map(() => 0),
    stepsMet: 0,
  });
  function finish(i: number, status: DrillAttempt['status']) {
    if (!active) return;
    active.last = Math.max(active.first, i);
    active.status = status;
    attempts.push(active);
    active = null;
    since = -1;
  }
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i] ?? null;
    const ready = rule.mode === 'cycle' ? matches(rule.ready, frame, aspect) : true;
    const stepIdx = Math.min(active?.stepsMet ?? 0, rule.steps.length - 1);
    const step = rule.steps[stepIdx]!;
    const hit = matches(step, frame, aspect);
    if (ready === null || hit === null) {
      unseen.push(i);
      if (rule.mode === 'hold' && active?.stepsMet === 1) awaitingHoldRelease = true;
      finish(i - 1, rule.mode === 'hold' && active?.stepsMet === 1 ? 'counted' : 'unclear');
      armed = false;
      continue;
    }
    if (rule.mode === 'hold') {
      if (!hit) {
        awaitingHoldRelease = false;
        if (active) finish(i - 1, active.stepsMet === 1 ? 'counted' : 'missed');
        continue;
      }
      if (awaitingHoldRelease) continue;
      active ??= fresh(i);
      const duration = ((i - active.first) * 1000) / fps;
      active.holdsMs[0] = Math.round(duration);
      if (duration >= step.holdMs) {
        if (!active.stepsMet) active.keyFrame = i;
        active.stepsMet = 1;
      }
      continue;
    }
    if (ready) {
      if (active) finish(i, active.stepsMet === rule.steps.length ? 'counted' : 'missed');
      armed = true;
      continue;
    }
    if (!armed) continue;
    active ??= fresh(i);
    if (active.stepsMet === rule.steps.length) {
      if (hit && since >= 0) {
        active.holdsMs[stepIdx] = Math.max(active.holdsMs[stepIdx]!, Math.round(((i - since) * 1000) / fps));
      } else since = -1;
      continue;
    }
    if (!hit) {
      since = -1;
      continue;
    }
    if (since < 0) since = i;
    const ms = ((i - since) * 1000) / fps;
    if (ms >= active.holdsMs[stepIdx]!) {
      active.holdsMs[stepIdx] = Math.round(ms);
      active.keyFrame = i;
    }
    if (ms >= step.holdMs) {
      active.stepsMet++;
      if (active.stepsMet < rule.steps.length) since = -1;
    }
  }
  if (active)
    finish(frames.length - 1, rule.mode === 'hold' && active.stepsMet === 1 ? 'counted' : 'unfinished');
  return {
    count: attempts.filter((a) => a.status === 'counted').length,
    attempts,
    unseenFrames: unseen.length,
    totalFrames: frames.length,
    goal: setResult(rule, attempts, unseen, frames.length, fps),
  };
}
