import { alignmentReport } from './push-up-alignment';

type RepStatus = 'valid' | 'partial' | 'too_fast';

/** Reads the assessor's recorded verdicts so later configuration changes never regrade an old set. */
export function pushUpReview(testCode: string, analysis: { kind: string; outputs: Record<string, unknown> }) {
  const reps: unknown = analysis.outputs.reps;
  if (testCode !== 'PUSH_UPS' || analysis.kind !== 'reps' || !Array.isArray(reps)) return null;
  const cues: { status: Exclude<RepStatus, 'valid'>; rep: number; frame: number }[] = [];
  let valid = 0;
  let partial = 0;
  let timed = 0;
  let fastestMs = Infinity;
  let slowestMs = 0;
  let shallowestAngle = 0;
  let deepestAngle = 180;
  let measuredDepth = 0;
  for (const [index, item] of (reps as unknown[]).entries()) {
    if (!item || typeof item !== 'object' || !('status' in item)) return null;
    if (
      'durationMs' in item &&
      typeof item.durationMs === 'number' &&
      Number.isFinite(item.durationMs) &&
      item.durationMs > 0
    ) {
      timed++;
      fastestMs = Math.min(fastestMs, item.durationMs);
      slowestMs = Math.max(slowestMs, item.durationMs);
    }
    if (
      'minAngle' in item &&
      typeof item.minAngle === 'number' &&
      item.minAngle >= 0 &&
      item.minAngle <= 180
    ) {
      measuredDepth++;
      deepestAngle = Math.min(deepestAngle, item.minAngle);
      shallowestAngle = Math.max(shallowestAngle, item.minAngle);
    }
    if (item.status === 'valid') {
      valid++;
      continue;
    }
    if (item.status !== 'partial' && item.status !== 'too_fast') return null;
    if (item.status === 'partial') partial++;
    if (
      !('bottomFrame' in item) ||
      typeof item.bottomFrame !== 'number' ||
      !Number.isSafeInteger(item.bottomFrame) ||
      item.bottomFrame < 0
    )
      return null;
    if (!cues.some((cue) => cue.status === item.status)) {
      cues.push({ status: item.status, rep: index + 1, frame: item.bottomFrame });
    }
  }
  const total = reps.length;
  const fast = total - valid - partial;
  // The most frequent recorded issue determines the drill. On a tie, practise depth first.
  const focus = valid === total ? 'progress' : partial >= fast ? 'depth' : 'tempo';
  const coaching = total ? { focus, nextRep: total + 1 } : null;
  // Only describe the range for the whole set when every rep has that measurement.
  const pace =
    total > 1 && timed === total
      ? {
          fastest: Math.round(fastestMs / 100) / 10,
          slowest: Math.round(slowestMs / 100) / 10,
        }
      : null;
  const depth =
    total > 1 && measuredDepth === total
      ? {
          deepest: Math.round(deepestAngle),
          shallowest: Math.round(shallowestAngle),
        }
      : null;
  const alignment = alignmentReport.safeParse(analysis.outputs.alignment);
  return {
    valid,
    total,
    cues,
    coaching,
    pace,
    depth,
    ...(alignment.success && { alignment: alignment.data }),
  };
}
