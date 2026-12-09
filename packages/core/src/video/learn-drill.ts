import { drillValue, scoreDrill } from './drill-score';
import type { DrillCondition, DrillPose, DrillRule } from './drill-rule';
import type { Landmark } from './pose';

type Frames = readonly (readonly Landmark[] | null)[];
export type RepRange = { first: number; last: number };
type Trace = { condition: DrillCondition; values: (number | null)[]; span: number };
type Learned = { ok: true; rule: DrillRule } | { ok: false; reason: 'visibility' | 'motion' | 'return' };

// Joint geometry, independent of the name of the drill, scale, and position in the image.
const chains = [
  ['shoulder', 'elbow', 'wrist'],
  ['hip', 'shoulder', 'elbow'],
  ['shoulder', 'hip', 'knee'],
  ['hip', 'knee', 'ankle'],
  ['knee', 'ankle', 'foot'],
  ['elbow', 'wrist', 'indexFinger'],
  ['ear', 'shoulder', 'hip'],
] as const;
const finite = (n: number | null): n is number => n !== null && Number.isFinite(n);
function quantile(numbers: number[], q: number) {
  const sorted = numbers.slice().sort((a, b) => a - b);
  return sorted[Math.round((sorted.length - 1) * q)]!;
}
function traces(frames: Frames, aspect: number) {
  const result: Trace[] = [];
  for (const [a, b, c] of chains) {
    for (const side of ['left.', 'right.']) {
      const condition: DrillCondition = {
        measure: 'angle',
        a: side + a,
        b: side + b,
        c: side + c,
        compare: 'atLeast',
        value: 0,
      };
      const raw = frames.map((f) => drillValue(condition, f, aspect));
      const values = raw.map((v, i) =>
        v === null ? null : quantile(raw.slice(Math.max(0, i - 1), i + 2).filter(finite), 0.5),
      );
      const seen = values.filter(finite);
      if (seen.length < 5 || seen.length < frames.length * 0.85) continue;
      result.push({ condition, values, span: quantile(seen, 0.95) - quantile(seen, 0.05) });
    }
  }
  return result.sort((a, b) => b.span - a.span);
}

/** Find a departure and return on the clearest moving joint. Never bridge a tracking gap. */
export function suggestRep(frames: Frames, aspect: number): RepRange | null {
  const channels = traces(frames, aspect);
  for (const { values, span } of channels) {
    if (span < 12) break; // Tiny fluctuations are indistinguishable from 2-D pose jitter.
    const seen = values.filter(finite);
    const low = quantile(seen, 0.05);
    const fromLow = seen[0]! < low + span / 2;
    const direction = fromLow ? 1 : -1;
    let first = -1,
      crossed = false;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (v == null) {
        first = -1;
        crossed = false;
        continue;
      }
      if (first < 0) {
        first = i;
        continue;
      }
      const distance = (direction * (v - values[first]!)) / span;
      if (crossed && distance <= 0.12) {
        // Arms and legs need not return on the same frame. Prefer a nearby endpoint
        // that lets the exercise retain all clearly demonstrated moving joints.
        let best: RepRange | null = null,
          coverage = 0;
        const stride = Math.max(1, Math.round((i - first) / 12));
        for (let end = i; end <= Math.min(i + stride * 3, frames.length - 1); end += stride) {
          const range = { first, last: end };
          const fit = learnDrill(frames, aspect, range);
          if (fit.ok && fit.rule.ready.conditions.length > coverage) {
            best = range;
            coverage = fit.rule.ready.conditions.length;
          }
        }
        if (best) return best;
        first = i;
        crossed = false;
      } else if (!crossed && distance <= 0) first = i;
      else if (distance >= 0.65) crossed = true;
    }
  }
  return null;
}

type Moving = Trace & { base: number; peak: number; change: number; margin: number };
function conditionAt(trace: Moving, value: number): DrillCondition {
  const atLeast = value > trace.base + trace.change / 2;
  return {
    ...trace.condition,
    compare: atLeast ? 'atLeast' : 'atMost',
    value: Math.max(0, Math.min(180, Math.round(value + (atLeast ? -trace.margin : trace.margin)))),
  };
}

/** Fit visible start/turn/return positions from one reviewed repetition. No footage is stored. */
export function learnDrill(frames: Frames, aspect: number, range: RepRange, tolerance?: number): Learned {
  const { first, last } = range;
  if (
    !Number.isInteger(first) ||
    !Number.isInteger(last) ||
    first < 0 ||
    last >= frames.length ||
    last - first < 4 ||
    !(aspect > 0) ||
    (tolerance !== undefined && (!Number.isFinite(tolerance) || tolerance <= 0))
  )
    return { ok: false, reason: 'motion' };
  const rep = frames.slice(first, last + 1);
  const channels = traces(rep, aspect);
  if (!channels.length) return { ok: false, reason: 'visibility' };
  if (channels[0]!.span < 12) return { ok: false, reason: 'motion' };
  const moving: Moving[] = [];
  for (const trace of channels) {
    if (trace.span < Math.max(12, channels[0]!.span * 0.32) || moving.length >= 6) break;
    const start = trace.values[0],
      end = trace.values.at(-1);
    if (start == null || end == null || trace.values.includes(null)) continue;
    if (Math.abs(end - start) > trace.span * 0.35) {
      if (!moving.length) return { ok: false, reason: 'return' };
      continue;
    }
    const base = (start + end) / 2;
    const peak = trace.values.reduce<number>(
      (best, v, i) => (v !== null && Math.abs(v - base) > Math.abs(trace.values[best]! - base) ? i : best),
      0,
    );
    const change = trace.values[peak]! - base;
    if (Math.abs(change) < 12) continue;
    // The suggested margin scales with the demonstrated excursion. A coach may override it in degrees.
    const margin = Math.min(Math.abs(change) / 3, tolerance ?? Math.abs(change) / 5);
    moving.push({ ...trace, base, peak, change, margin });
  }
  if (!moving.length) return { ok: false, reason: 'visibility' };
  const anchors: number[] = [];
  for (const channel of moving) {
    if (!anchors.some((i) => Math.abs(channel.values[i]! - channel.values[channel.peak]!) <= channel.margin))
      anchors.push(channel.peak);
  }
  const ready: DrillPose = { match: 'all', conditions: moving.map((c) => conditionAt(c, c.base)) };
  const steps = anchors
    .sort((a, b) => a - b)
    .map((index) => {
      const active = moving.filter((c) => Math.abs(c.values[index]! - c.base) > Math.abs(c.change) / 2);
      const conditions = active.map((c) => conditionAt(c, c.values[index]!));
      // Direction relative to gravity distinguishes an overhead press from merely straightening the elbow.
      // Use ordering (zero) so height in the image and differences in arm length do not set the target.
      for (const side of ['left.', 'right.']) {
        if (
          conditions.length >= 8 ||
          !active.some((c) => c.condition.b === side + 'elbow' || c.condition.b === side + 'shoulder')
        )
          continue;
        const vertical: DrillCondition = {
          measure: 'vertical',
          a: side + 'wrist',
          b: side + 'shoulder',
          compare: 'above',
          value: 0,
        };
        const order = drillValue(vertical, rep[index]!, aspect);
        if (order !== null && Math.abs(order) > 1)
          conditions.push({ ...vertical, compare: order > 0 ? 'above' : 'below' });
      }
      return { match: 'all' as const, conditions, holdMs: 0 };
    });
  const rule: DrillRule = { version: 1, mode: 'cycle', ready, steps };
  // The unsmoothed recording itself must satisfy the generated positions in order.
  if (scoreDrill(rule, rep, 1, aspect).count !== 1) return { ok: false, reason: 'return' };
  return { ok: true, rule };
}
