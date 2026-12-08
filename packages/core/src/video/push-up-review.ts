type RepStatus = 'valid' | 'partial' | 'too_fast';

/** Reads the assessor's recorded verdicts so later configuration changes never regrade an old set. */
export function pushUpReview(testCode: string, analysis: { kind: string; outputs: Record<string, unknown> }) {
  const reps: unknown = analysis.outputs.reps;
  if (testCode !== 'PUSH_UPS' || analysis.kind !== 'reps' || !Array.isArray(reps)) return null;
  const cues: { status: Exclude<RepStatus, 'valid'>; rep: number; frame: number }[] = [];
  let valid = 0;
  for (const [index, item] of (reps as unknown[]).entries()) {
    if (!item || typeof item !== 'object' || !('status' in item)) return null;
    if (item.status === 'valid') {
      valid++;
      continue;
    }
    if (item.status !== 'partial' && item.status !== 'too_fast') return null;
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
  return { valid, total: reps.length, cues };
}
