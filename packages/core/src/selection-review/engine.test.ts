import { describe, expect, it } from 'vitest';
import { analyseSelection, selectionScenario } from './engine';
import { selectionRubric, selectionReviewSettings, type SelectionReviewCandidate } from './schemas';

const rubric = selectionRubric.parse({
  version: 1,
  formula: 'weighted_percentile_v1',
  validFrom: '2026-01-01',
  asOf: '2026-12-08',
  criteria: [
    { key: 'speed', label: 'Speed', basis: 'v1', weight: 0.5, minWeight: 0.2, maxWeight: 0.8, minimum: 20 },
    { key: 'power', label: 'Power', basis: 'v1', weight: 0.5, minWeight: 0.2, maxWeight: 0.8, minimum: null },
  ],
});
const settings = selectionReviewSettings.parse({
  enabled: true,
  maxCandidates: 100,
  maxFindings: 100,
  maxScenarios: 10,
  scoreTolerance: 0.1,
  decimals: 2,
  aiEnabled: false,
  maxTokens: 1000,
  timeoutMs: 1000,
});
function candidate(
  token: string,
  decision: SelectionReviewCandidate['decision'],
  speed: number,
  power: number,
): SelectionReviewCandidate {
  return {
    token,
    category: 'U18',
    decision,
    evidence: [speed, power].map((percentile, i) => ({
      id: token + '-' + i,
      criterionKey: i ? 'power' : 'speed',
      basis: 'v1',
      sourceId: '00000000-0000-4000-8000-000000000001',
      sourceVersion: '1',
      measuredOn: '2026-10-01',
      percentile,
      verified: true,
      superseded: false,
    })),
  };
}

describe('selection review contracts and deterministic engine', () => {
  it('validates unique criteria, finite normalized values, windows and weights', () => {
    expect(selectionRubric.safeParse({ ...rubric, criteria: [rubric.criteria[0]] }).success).toBe(false);
    expect(
      selectionRubric.safeParse({ ...rubric, criteria: [rubric.criteria[0], rubric.criteria[0]] }).success,
    ).toBe(false);
    expect(selectionRubric.safeParse({ ...rubric, validFrom: '2027-01-01' }).success).toBe(false);
    expect(selectionReviewSettings.safeParse({ ...settings, scoreTolerance: -1 }).success).toBe(false);
  });
  it('finds an excluded stronger candidate with precise evidence references', () => {
    const r = analyseSelection(
      rubric,
      [candidate('B', 'not_selected', 90, 80), candidate('A', 'selected', 60, 70)],
      settings,
    );
    expect(r.scores.map((s) => s.score)).toEqual([65, 85]);
    expect(r.findings.find((f) => f.kind === 'excluded_comparable')).toMatchObject({
      candidates: ['B', 'A'],
      values: [85, 65],
      evidenceIds: ['B-0', 'B-1', 'A-0', 'A-1'],
    });
  });
  it('does not impute or renormalize missing, ambiguous or incomparable evidence', () => {
    for (const edit of [
      (c: SelectionReviewCandidate) => c.evidence.pop(),
      (c: SelectionReviewCandidate) => {
        c.evidence[0]!.basis = 'different';
      },
      (c: SelectionReviewCandidate) => {
        c.evidence.push({ ...c.evidence[0]!, id: 'duplicate' });
      },
    ]) {
      const c = candidate('A', null, 80, 80);
      edit(c);
      expect(analyseSelection(rubric, [c], settings).scores[0]!.score).toBeNull();
    }
  });
  it('rejects stale, future, unverified and superseded observations', () => {
    for (const patch of [
      { measuredOn: '2025-12-31' },
      { measuredOn: '2027-01-01' },
      { verified: false },
      { superseded: true },
    ]) {
      const c = candidate('A', null, 80, 80);
      Object.assign(c.evidence[0]!, patch);
      expect(analyseSelection(rubric, [c], settings).scores[0]!.score).toBeNull();
    }
  });
  it('keeps readiness findings separate from shortlist challenges', () => {
    expect(
      analyseSelection(rubric, [candidate('A', null, 30, 40), candidate('B', null, 90, 90)], settings)
        .findings,
    ).toEqual([]);
    const c = candidate('A', 'selected', 10, 80);
    expect(analyseSelection(rubric, [c], settings).findings[0]!.kind).toBe('minimum_not_met');
    expect(
      analyseSelection(
        rubric,
        [candidate('A', 'selected', 20, 0), candidate('B', 'not_selected', 10, 100)],
        settings,
      ).findings.some((f) => f.kind === 'excluded_comparable'),
    ).toBe(false);
  });
  it('does not compare categories and keeps ties explicit', () => {
    const a = candidate('A', 'selected', 80, 80),
      b = candidate('B', 'waitlist', 80, 80);
    expect(analyseSelection(rubric, [a, b], settings).findings[0]!.kind).toBe('boundary_tie');
    b.category = 'U21';
    expect(analyseSelection(rubric, [a, b], settings).findings).toEqual([]);
  });
  it('is independent of input order and does not mutate decisions or rubric', () => {
    const list = [candidate('A', 'selected', 90, 40), candidate('B', 'waitlist', 40, 90)];
    const before = JSON.stringify({ list, rubric });
    expect(analyseSelection(rubric, list, settings)).toEqual(
      analyseSelection(rubric, [...list].reverse(), settings),
    );
    const scenario = selectionScenario(rubric, list, { speed: 0.2, power: 0.8 }, settings);
    expect(scenario.scores.map((s) => s.score)).toEqual([50, 80]);
    expect(JSON.stringify({ list, rubric })).toBe(before);
  });
  it('rejects out-of-range, missing or unknown scenario weights and oversized pools', () => {
    const cases: Record<string, number>[] = [
      { speed: 0.9, power: 0.1 },
      { speed: 0.5 },
      { speed: 0.5, power: 0.5, other: 0 },
    ];
    for (const weights of cases) expect(() => selectionScenario(rubric, [], weights, settings)).toThrow();
    expect(() =>
      analyseSelection(rubric, [candidate('A', null, 1, 1), candidate('B', null, 1, 1)], {
        ...settings,
        maxCandidates: 1,
      }),
    ).toThrow();
  });
  it('exposes truncation and rejects ambiguous candidate or evidence identifiers', () => {
    const a = candidate('A', 'selected', 80, 80),
      b = candidate('B', 'waitlist', 80, 80);
    a.evidence = [];
    b.evidence = [];
    const r = analyseSelection(rubric, [a, b], { ...settings, maxFindings: 1 });
    expect(r.truncated).toBe(true);
    expect(r.totalFindings).toBe(4);
    expect(() => analyseSelection(rubric, [a, a], settings)).toThrow();
  });
});
