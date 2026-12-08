import { median } from '../video/signal';

/**
 * "What works" (FR-ANL-12): for closed cases, how often each kind of intervention was followed by an
 * improvement, by sport and age category. Descriptive only: it does not show that the intervention caused
 * the change. Cells with too few cases are suppressed so small groups are not over-read or identified.
 */
export interface InterventionOutcomeRow {
  caseId: string;
  typeCode: string;
  sport: string;
  ageBand: string;
  /** The case's closing outcome code (case_outcome), or null when none was recorded. */
  outcome: string | null;
  /** Days from the case opening to its closing. */
  days: number | null;
}

export interface WhatWorksCell {
  typeCode: string;
  sport: string;
  ageBand: string;
  cases: number;
  /** Share of cases closed as recovered or improved, 0–1; null when suppressed. */
  improvedShare: number | null;
  medianDays: number | null;
  suppressed: boolean;
}

/** Outcomes that count as an improvement. */
export const IMPROVED_OUTCOMES: readonly string[] = ['recovered', 'improved'];

/** One cell per intervention type, sport and age category; a case counts once per cell. */
export function summariseInterventions(
  rows: readonly InterventionOutcomeRow[],
  minCases: number,
): WhatWorksCell[] {
  const cells = new Map<
    string,
    {
      key: Omit<WhatWorksCell, 'cases' | 'improvedShare' | 'medianDays' | 'suppressed'>;
      byCase: Map<string, InterventionOutcomeRow>;
    }
  >();
  for (const r of rows) {
    const k = `${r.typeCode}|${r.sport}|${r.ageBand}`;
    let cell = cells.get(k);
    if (!cell) {
      cell = { key: { typeCode: r.typeCode, sport: r.sport, ageBand: r.ageBand }, byCase: new Map() };
      cells.set(k, cell);
    }
    cell.byCase.set(r.caseId, r);
  }
  return [...cells.values()]
    .map(({ key, byCase }) => {
      const list = [...byCase.values()];
      const suppressed = list.length < minCases;
      const improved = list.filter((r) => r.outcome !== null && IMPROVED_OUTCOMES.includes(r.outcome)).length;
      const days = list.map((r) => r.days).filter((d): d is number => d !== null);
      return {
        ...key,
        cases: list.length,
        improvedShare: suppressed ? null : improved / list.length,
        medianDays: suppressed || !days.length ? null : median(days),
        suppressed,
      };
    })
    .sort(
      (a, b) =>
        a.typeCode.localeCompare(b.typeCode) ||
        a.sport.localeCompare(b.sport) ||
        a.ageBand.localeCompare(b.ageBand),
    );
}
