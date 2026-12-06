/**
 * Wellness check-in (FR-TRN-07): five items on a 1–5 scale where 5 is best (slept well, fresh, no
 * soreness, relaxed, good mood), so a low total always means "check in with this athlete".
 */
export const WELLNESS_ITEMS = ['sleep', 'fatigue', 'soreness', 'stress', 'mood'] as const;
export type WellnessItem = (typeof WELLNESS_ITEMS)[number];
export type WellnessScores = Record<WellnessItem, number>;

/** From config `training.wellness_red_flag`. */
export interface WellnessRedFlagRule {
  anyItemAtMost: number;
  sumAtMost: number;
}

export function wellnessTotal(s: WellnessScores): number {
  return WELLNESS_ITEMS.reduce((sum, k) => sum + s[k], 0);
}

/** The items that triggered the flag (empty when there is no flag); 'total' when the sum is low. */
export function wellnessRedFlags(s: WellnessScores, rule: WellnessRedFlagRule): (WellnessItem | 'total')[] {
  const low: (WellnessItem | 'total')[] = WELLNESS_ITEMS.filter((k) => s[k] <= rule.anyItemAtMost);
  if (wellnessTotal(s) <= rule.sumAtMost) low.push('total');
  return low;
}
