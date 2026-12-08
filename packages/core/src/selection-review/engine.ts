import {
  selectionRubric,
  selectionReviewCandidate,
  selectionReviewSettings,
  selectionScenarioInput,
  type SelectionRubric,
  type SelectionReviewCandidate,
  type SelectionReviewSettings,
  type SelectionFinding,
} from './schemas';

export interface SelectionScore {
  token: string;
  score: number | null;
  evidenceIds: string[];
}

/** Source services must supply only authorized evidence; this pure function never performs retrieval. */
export function analyseSelection(
  rubric: SelectionRubric,
  candidates: readonly SelectionReviewCandidate[],
  settings: SelectionReviewSettings,
) {
  const r = selectionRubric.parse(rubric),
    config = selectionReviewSettings.parse(settings);
  if (candidates.length > config.maxCandidates) throw new Error('Candidate limit exceeded');
  const pool = candidates
    .map((c) => selectionReviewCandidate.parse(c))
    .sort((a, b) => a.token.localeCompare(b.token));
  if (new Set(pool.map((c) => c.token)).size !== pool.length) throw new Error('Duplicate candidate token');
  const ids = pool.flatMap((c) => c.evidence.map((e) => e.id));
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate evidence identifier');
  const findings: SelectionFinding[] = [];
  let totalFindings = 0;
  const add = (f: Omit<SelectionFinding, 'id'>) => {
    totalFindings++;
    if (findings.length < config.maxFindings) findings.push({ ...f, id: `F-${totalFindings}` });
  };
  const rawScores = new Map<string, number>();
  const meetsMinimum = new Set<string>();
  const scores: SelectionScore[] = pool.map((c) => {
    let total = 0,
      complete = true,
      eligible = true;
    const evidenceIds: string[] = [];
    for (const criterion of r.criteria) {
      const evidence = c.evidence.filter((e) => e.criterionKey === criterion.key);
      const e = evidence[0];
      if (
        evidence.length !== 1 ||
        !e ||
        e.basis !== criterion.basis ||
        !e.verified ||
        e.superseded ||
        e.measuredOn < r.validFrom ||
        e.measuredOn > r.asOf
      ) {
        complete = false;
        add({
          kind: evidence.length ? 'ineligible_evidence' : 'missing_evidence',
          candidates: [c.token],
          criterionKey: criterion.key,
          evidenceIds: evidence.map((x) => x.id),
          values: [],
        });
        continue;
      }
      evidenceIds.push(e.id);
      total += criterion.weight * e.percentile;
      if (criterion.minimum !== null && e.percentile < criterion.minimum) {
        eligible = false;
        add({
          kind: 'minimum_not_met',
          candidates: [c.token],
          criterionKey: criterion.key,
          evidenceIds: [e.id],
          values: [e.percentile, criterion.minimum],
        });
      }
    }
    if (complete) rawScores.set(c.token, total);
    if (complete && eligible) meetsMinimum.add(c.token);
    return { token: c.token, score: complete ? Number(total.toFixed(config.decimals)) : null, evidenceIds };
  });
  const byToken = new Map(scores.map((s) => [s.token, s]));
  for (const excluded of pool.filter((c) => c.decision === 'waitlist' || c.decision === 'not_selected')) {
    if (!meetsMinimum.has(excluded.token)) continue;
    for (const selected of pool.filter(
      (c) => c.decision === 'selected' && c.category === excluded.category,
    )) {
      const a = rawScores.get(excluded.token),
        b = rawScores.get(selected.token);
      if (a === undefined || b === undefined || a < b - config.scoreTolerance) continue;
      add({
        kind: Math.abs(a - b) <= config.scoreTolerance ? 'boundary_tie' : 'excluded_comparable',
        candidates: [excluded.token, selected.token],
        criterionKey: null,
        evidenceIds: [
          ...byToken.get(excluded.token)!.evidenceIds,
          ...byToken.get(selected.token)!.evidenceIds,
        ],
        values: [byToken.get(excluded.token)!.score!, byToken.get(selected.token)!.score!],
      });
    }
  }
  return {
    scores,
    findings,
    totalFindings,
    truncated: totalFindings > findings.length,
    rubricVersion: r.version,
  };
}

/** Exploratory changes are bounded by the approved rubric and never alter the official criteria. */
export function selectionScenario(
  rubric: SelectionRubric,
  candidates: readonly SelectionReviewCandidate[],
  weights: Record<string, number>,
  settings: SelectionReviewSettings,
) {
  const parsed = selectionScenarioInput.parse({ weights }).weights;
  if (
    Object.keys(parsed).length !== rubric.criteria.length ||
    rubric.criteria.some((c) => parsed[c.key] === undefined)
  )
    throw new Error('Provide exactly the approved criterion keys');
  const scenario = selectionRubric.parse({
    ...rubric,
    criteria: rubric.criteria.map((c) => ({ ...c, weight: parsed[c.key] })),
  });
  return analyseSelection(scenario, candidates, settings);
}
