import { expect, it } from 'vitest';
import { challengeCandidates, comparePushUpSets, phaseFrame, type SetEvidence } from './breakthrough';
const rules = { minPairs: 2, minPairFraction: 0.6, minElbowCoverage: 0.8, minChangedReps: 1 };
function set(flags: (boolean | null)[], fps = 30): SetEvidence {
  return {
    version: 1,
    model: 'pose',
    fps,
    criteria: { low: 90, high: 150, minRepMs: 400, minFps: 30 },
    alignment: { minCoverage: 0.7, offsetFraction: 0.065, holdMs: 250 },
    reps: flags.map((f, i) => ({
      startFrame: i * fps,
      bottomFrame: (i + 0.4) * fps,
      endFrame: (i + 1) * fps,
      status: 'valid',
      hipsLow: f ? (i + 0.6) * fps : null,
      hipsHigh: null,
      elbowCoverage: 1,
      hipCoverage: f === null ? 0 : 1,
    })),
  };
}
it('pairs attempts by ordinal and synchronizes evidence across different frame rates', () => {
  const a = set([false, true, true]),
    b = set([false, false, true], 60);
  const r = comparePushUpSets(a, b, 'hipsLow', rules);
  expect(r).toMatchObject({ outcome: 'improved', matched: 3, before: 2, after: 1, example: { rep: 2 } });
  expect(phaseFrame(r.example!.before, r.example!.focus)).toBe(48);
  expect(phaseFrame(r.example!.after, r.example!.focus)).toBe(96);
  expect(r.attempts).toEqual([
    { rep: 1, before: false, after: false },
    { rep: 2, before: true, after: false },
    { rep: 3, before: true, after: true },
  ]);
  expect(comparePushUpSets(b, a, 'hipsLow', rules).outcome).toBe('worsened');
  expect(comparePushUpSets(a, a, 'hipsLow', rules).outcome).toBe('similar');
});
it('withholds conclusions if the target attempt is missing, obscured or settings changed', () => {
  const a = set([false, false, true]);
  for (const b of [set([false, false]), set([false, false, null])])
    expect(comparePushUpSets(a, b, 'hipsLow', rules)).toMatchObject({
      outcome: 'inconclusive',
      reason: 'missingTarget',
    });
  const b = set([false, false, false]);
  b.reps[2]!.status = 'partial';
  expect(comparePushUpSets(a, b, 'hipsLow', rules)).toMatchObject({
    outcome: 'inconclusive',
    reason: 'missingTarget',
    matched: 2,
  });
  b.criteria.low = 85;
  expect(comparePushUpSets(a, b, 'hipsLow', rules).reason).toBe('settings');
  expect(challengeCandidates(set([null, null, null]), rules)).toEqual([]);
  expect(challengeCandidates(set([false, false, false]), rules)).toEqual([
    { cue: 'repeat', reps: [1, 2, 3] },
  ]);
});
