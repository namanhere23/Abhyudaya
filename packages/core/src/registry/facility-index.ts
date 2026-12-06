import type { FacilityCondition } from '../codes';

/** One inventory row of an institution (PRD FR-REG-05). */
export interface FacilityItem {
  facilityTypeCode: string;
  count: number;
  condition: FacilityCondition;
}

/** What a sport needs (reference table `facility_requirements`, editable by admins). */
export interface FacilityRequirement {
  facilityTypeCode: string;
  weight: number;
  minCount: number;
}

/** Share of full value each condition keeps (config `registry.facility_condition_scores`). */
export type ConditionScores = Record<FacilityCondition, number>;

export interface FacilityIndexLine {
  facilityTypeCode: string;
  weight: number;
  required: number;
  /** Usable units: rows marked `unavailable` do not count. */
  available: number;
  /** Count-weighted condition score of the usable units, 0–1 (0 when none). */
  conditionScore: number;
  /** min(1, available / required) × conditionScore, 0–1. */
  score: number;
}

export interface FacilityIndexResult {
  /** 0–100, or null when the sport lists no requirements. */
  index: number | null;
  lines: FacilityIndexLine[];
  /** Required facility types with no usable unit: where investment would help most. */
  missing: string[];
}

/**
 * Facility Index for one institution and sport (PRD §15.9): each required item scores by availability and
 * condition, and the weighted mean is scaled to 0–100.
 */
export function facilityIndex(
  inventory: FacilityItem[],
  requirements: FacilityRequirement[],
  scores: ConditionScores,
): FacilityIndexResult {
  const totalWeight = requirements.reduce((sum, r) => sum + Math.max(0, r.weight), 0);
  if (!requirements.length || totalWeight <= 0) return { index: null, lines: [], missing: [] };

  const lines = requirements.map((req): FacilityIndexLine => {
    const usable = inventory.filter(
      (i) => i.facilityTypeCode === req.facilityTypeCode && i.condition !== 'unavailable' && i.count > 0,
    );
    const available = usable.reduce((sum, i) => sum + i.count, 0);
    const conditionScore = available
      ? usable.reduce((sum, i) => sum + i.count * (scores[i.condition] ?? 0), 0) / available
      : 0;
    const required = Math.max(1, req.minCount);
    return {
      facilityTypeCode: req.facilityTypeCode,
      weight: req.weight,
      required,
      available,
      conditionScore,
      score: Math.min(1, available / required) * conditionScore,
    };
  });
  const weighted = lines.reduce((sum, l) => sum + Math.max(0, l.weight) * l.score, 0);
  return {
    index: Math.round((100 * weighted) / totalWeight),
    lines,
    missing: lines.filter((l) => l.available === 0).map((l) => l.facilityTypeCode),
  };
}
