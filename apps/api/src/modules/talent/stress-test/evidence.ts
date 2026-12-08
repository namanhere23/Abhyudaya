import { eq } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import { istToday, type SelectionRubric, type SelectionReviewCandidate } from '@khel/core';
import { selectionMeasurements } from '../../assessment/selection-evidence';
import { selectionPercentiles } from '../../analytics/selection-evidence';
import { selectionSubjects } from '../../registry/selection-evidence';
import { canonicalJson, sha256Hex } from '../../../lib/canonical';

/** Caller must hold Selections.access through this transaction before assembling event evidence. */
export async function reviewEvidence(ex: DbOrTx, selectionId: string, rubric?: SelectionRubric) {
  const pool = await ex
    .select()
    .from(s.selectionCandidates)
    .where(eq(s.selectionCandidates.selectionId, selectionId));
  const subjects = await selectionSubjects(
    ex,
    pool.map((c) => c.athleteId),
  );
  const allowed = subjects.filter(
    (a) => a.status === 'active' && a.purposes.includes('development_monitoring'),
  );
  const byAthlete = new Map(allowed.map((a) => [a.id, a]));
  const measurements = await selectionMeasurements(
    ex,
    allowed.map((a) => a.id),
  );
  const scores = await selectionPercentiles(
    ex,
    measurements.map((r) => r.id),
  );
  const byResult = new Map(scores.map((r) => [r.resultId, r]));
  const catalog = new Map<string, { key: string; basis: string; label: string; labelHi: string | null }>();
  const asOf = rubric?.asOf ?? istToday();
  let suggestedFrom = asOf;
  const candidates: SelectionReviewCandidate[] = pool
    .map((c) => {
      const evidence: SelectionReviewCandidate['evidence'] = [];
      const used = new Set<string>();
      for (const r of measurements.filter((r) => r.athleteId === c.athleteId)) {
        const score = byResult.get(r.id);
        if (!score || r.measuredOn > asOf) continue;
        const basis = `${r.testVersionId}/${score.normVersion}`;
        const identity = `${r.testCode}/${basis}`;
        if (!rubric) catalog.set(identity, { key: r.testCode, basis, label: r.label, labelHi: r.labelHi });
        if (r.measuredOn < suggestedFrom) suggestedFrom = r.measuredOn;
        if (used.has(identity)) continue;
        if (rubric && !rubric.criteria.some((x) => x.key === r.testCode && x.basis === basis)) continue;
        used.add(identity);
        evidence.push({
          id: `${c.maskedCode}/${r.id}`,
          criterionKey: r.testCode,
          sourceId: r.id,
          sourceVersion: `${r.updatedAt.toISOString()}/${score.updatedAt.toISOString()}`,
          measuredOn: r.measuredOn,
          basis,
          percentile: score.percentile,
          verified: r.verified === 'verified',
          superseded: false,
        });
      }
      return {
        token: c.maskedCode,
        category: byAthlete.get(c.athleteId)?.sex ?? 'withheld',
        decision: c.decision,
        evidence,
      };
    })
    .sort((a, b) => a.token.localeCompare(b.token));
  return {
    candidates,
    catalog: [...catalog.values()].sort((a, b) => a.label.localeCompare(b.label)),
    subjectIds: allowed.map((a) => a.id),
    suggestedFrom,
    asOf,
    restricted: candidates.filter((c) => c.category === 'withheld').map((c) => c.token),
    aiAllowed:
      pool.length > 0 && pool.every((c) => byAthlete.get(c.athleteId)?.purposes.includes('external_sharing')),
  };
}

export function reviewFingerprint(
  revision: number,
  rubric: SelectionRubric,
  candidates: SelectionReviewCandidate[],
) {
  return sha256Hex(canonicalJson({ revision, rubric, candidates }));
}
