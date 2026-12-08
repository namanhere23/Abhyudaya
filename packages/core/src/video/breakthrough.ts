import { z } from 'zod';
import { alignmentReport, alignmentSettings } from './push-up-alignment';
import type { Rep } from './reps';

export const cueId = z.enum(['hipsLow', 'hipsHigh', 'depth', 'tempo', 'repeat']);
export type CueId = z.infer<typeof cueId>;
export const comparisonRules = z.object({
  minPairs: z.number().int().positive(),
  minPairFraction: z.number().positive().max(1),
  minElbowCoverage: z.number().positive().max(1),
  minChangedReps: z.number().int().positive(),
});
export type ComparisonRules = z.infer<typeof comparisonRules>;
const frame = z.number().int().nonnegative();
const anchors = z.object({ startFrame: frame, bottomFrame: frame, endFrame: frame });
export type RepAnchors = z.infer<typeof anchors>;
const evidenceRep = anchors.extend({
  status: z.enum(['valid', 'partial', 'too_fast']),
  elbowCoverage: z.number().min(0).max(1),
  hipCoverage: z.number().min(0).max(1),
  hipsLow: frame.nullable(),
  hipsHigh: frame.nullable(),
});
export const setEvidence = z.object({
  version: z.literal(1),
  model: z.string(),
  fps: z.number().positive(),
  criteria: z.object({ low: z.number(), high: z.number(), minRepMs: z.number(), minFps: z.number() }),
  alignment: alignmentSettings,
  reps: z.array(evidenceRep).min(1),
});
export type SetEvidence = z.infer<typeof setEvidence>;
export function buildSetEvidence(
  reps: Rep[],
  elbow: (number | null)[],
  hip: (number | null)[],
  report: z.infer<typeof alignmentReport>,
  metadata: Omit<SetEvidence, 'version' | 'reps'>,
): SetEvidence {
  const coverage = (values: (number | null)[], start: number, end: number) =>
    values.slice(start, end + 1).filter((v) => v !== null).length / (end - start + 1);
  const peaks = new Map(report.findings.map((f) => [f.rep + '/' + f.kind, f.peakFrame]));
  return {
    version: 1,
    ...metadata,
    reps: reps.map((r, i) => ({
      startFrame: r.startFrame,
      bottomFrame: r.bottomFrame,
      endFrame: r.endFrame,
      status: r.status,
      elbowCoverage: coverage(elbow, r.startFrame, r.endFrame),
      hipCoverage: coverage(hip, r.startFrame, r.endFrame),
      hipsLow: peaks.get(i + 1 + '/hipsLow') ?? null,
      hipsHigh: peaks.get(i + 1 + '/hipsHigh') ?? null,
    })),
  };
}

function issue(set: SetEvidence, i: number, cue: CueId, rules: ComparisonRules): boolean | null {
  const r = set.reps[i];
  if (!r || r.elbowCoverage < rules.minElbowCoverage) return null;
  if (cue === 'depth') return r.status === 'partial';
  if (cue === 'tempo') return (r.endFrame - r.startFrame) * 1000 < set.criteria.minRepMs * set.fps;
  if (r.hipCoverage < set.alignment.minCoverage) return null;
  if (cue === 'repeat') return r.status !== 'valid' || r.hipsLow !== null || r.hipsHigh !== null;
  return r[cue] !== null;
}
/** Evidence IDs are one-based attempt numbers, including partial attempts. */
export function challengeCandidates(set: SetEvidence, rules: ComparisonRules) {
  const candidates: { cue: CueId; reps: number[] }[] = [];
  for (const cue of cueId.options) {
    const values = set.reps.map((_, i) => issue(set, i, cue, rules));
    const assessed = values.filter((v) => v !== null).length;
    if (assessed < rules.minPairs || assessed / values.length < rules.minPairFraction) continue;
    const hits = values.flatMap((v, i) => (v ? [i + 1] : []));
    if (cue === 'repeat') {
      if (!hits.length && assessed === values.length)
        candidates.push({ cue, reps: values.map((_, i) => i + 1) });
    } else if (hits.length) candidates.push({ cue, reps: hits });
  }
  return candidates;
}
export const comparisonView = z.object({
  outcome: z.enum(['improved', 'similar', 'worsened', 'inconclusive']),
  reason: z.enum(['comparable', 'settings', 'coverage', 'missingTarget']),
  matched: frame,
  excluded: frame,
  before: frame,
  after: frame,
  attempts: z
    .array(
      z.object({
        rep: z.number().int().positive(),
        before: z.boolean().nullable(),
        after: z.boolean().nullable(),
        differentDepth: z.boolean().optional(),
      }),
    )
    .default([]),
  example: z
    .object({
      rep: z.number().int().positive(),
      before: anchors,
      after: anchors,
      focus: z.number().min(0).max(2),
      beforeIssue: z.boolean(),
      afterIssue: z.boolean(),
    })
    .nullable(),
});
export type RepComparison = z.infer<typeof comparisonView>;
export function phaseFrame(r: RepAnchors, phase: number) {
  return Math.round(
    phase <= 1
      ? r.startFrame + (r.bottomFrame - r.startFrame) * phase
      : r.bottomFrame + (r.endFrame - r.bottomFrame) * (phase - 1),
  );
}
export function comparePushUpSets(
  a: SetEvidence,
  b: SetEvidence,
  cue: CueId,
  rules: ComparisonRules,
): RepComparison {
  const total = Math.max(a.reps.length, b.reps.length);
  const result: RepComparison = {
    outcome: 'inconclusive',
    reason: 'settings',
    matched: 0,
    excluded: total,
    before: 0,
    after: 0,
    attempts: [],
    example: null,
  };
  // Parse into canonical schema order. JSONB storage may change object key order.
  const signature = (s: SetEvidence) =>
    JSON.stringify([
      s.version,
      s.model,
      s.criteria.low,
      s.criteria.high,
      s.criteria.minRepMs,
      s.criteria.minFps,
      s.alignment.minCoverage,
      s.alignment.holdMs,
      s.alignment.offsetFraction,
    ]);
  if (signature(a) !== signature(b)) return result;
  const pairs: { i: number; first: boolean; second: boolean }[] = [];
  let missedTarget = false;
  for (let i = 0; i < total; i++) {
    const first = issue(a, i, cue, rules),
      second = issue(b, i, cue, rules);
    // Changing from full depth to a partial rep changes the movement being assessed.
    const differentDepth =
      cue !== 'depth' &&
      cue !== 'repeat' &&
      first !== null &&
      second !== null &&
      (a.reps[i]!.status === 'partial') !== (b.reps[i]!.status === 'partial');
    result.attempts.push({
      rep: i + 1,
      before: first,
      after: second,
      ...(differentDepth && { differentDepth }),
    });
    if (first === null || second === null || differentDepth) {
      if (first === true || (cue === 'repeat' && i < a.reps.length)) missedTarget = true;
      continue;
    }
    pairs.push({ i, first, second });
    result.before += Number(first);
    result.after += Number(second);
  }
  result.matched = pairs.length;
  result.excluded = total - pairs.length;
  if (missedTarget) {
    result.reason = 'missingTarget';
    return result;
  }
  if (pairs.length < rules.minPairs || pairs.length / total < rules.minPairFraction) {
    result.reason = 'coverage';
    return result;
  }
  const delta = result.before - result.after;
  result.reason = 'comparable';
  result.outcome = Math.abs(delta) < rules.minChangedReps ? 'similar' : delta > 0 ? 'improved' : 'worsened';
  const pair =
    (delta === 0 ? pairs.find((p) => p.first && p.second) : undefined) ??
    pairs.find((p) =>
      delta > 0 ? p.first && !p.second : delta < 0 ? !p.first && p.second : p.first === p.second,
    ) ??
    pairs[0]!;
  const before = a.reps[pair.i]!,
    after = b.reps[pair.i]!;
  const anchorRep = pair.first ? before : after;
  const peak = cue === 'hipsLow' || cue === 'hipsHigh' ? anchorRep[cue] : null;
  const focus =
    peak == null
      ? 1
      : peak <= anchorRep.bottomFrame
        ? (peak - anchorRep.startFrame) / Math.max(1, anchorRep.bottomFrame - anchorRep.startFrame)
        : 1 + (peak - anchorRep.bottomFrame) / Math.max(1, anchorRep.endFrame - anchorRep.bottomFrame);
  result.example = {
    rep: pair.i + 1,
    before: anchors.parse(before),
    after: anchors.parse(after),
    focus,
    beforeIssue: pair.first,
    afterIssue: pair.second,
  };
  return result;
}
