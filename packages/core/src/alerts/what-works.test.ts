import { describe, expect, it } from 'vitest';
import { summariseInterventions, type InterventionOutcomeRow } from './what-works';

const row = (
  caseId: string,
  outcome: string | null,
  days: number | null,
  over: Partial<InterventionOutcomeRow> = {},
): InterventionOutcomeRow => ({
  caseId,
  typeCode: 'technique',
  sport: 'Athletics',
  ageBand: 'U14',
  outcome,
  days,
  ...over,
});

describe('summariseInterventions (FR-ANL-12)', () => {
  it('gives the improved share and median days of a cell', () => {
    const cells = summariseInterventions(
      [
        row('c1', 'recovered', 10),
        row('c2', 'improved', 20),
        row('c3', 'no_change', 30),
        row('c4', 'referred', 40),
        row('c5', null, null),
        row('c6', 'improved', 60),
      ],
      5,
    );
    expect(cells).toEqual([
      {
        typeCode: 'technique',
        sport: 'Athletics',
        ageBand: 'U14',
        cases: 6,
        improvedShare: 3 / 6,
        medianDays: 30,
        suppressed: false,
      },
    ]);
  });

  it('suppresses cells with fewer cases than the minimum', () => {
    const cells = summariseInterventions(
      ['a', 'b', 'c', 'd'].map((id) => row(id, 'improved', 5)),
      5,
    );
    expect(cells[0]).toMatchObject({ cases: 4, improvedShare: null, medianDays: null, suppressed: true });
  });

  it('counts a case once per cell and splits cells by type, sport and age category', () => {
    const cells = summariseInterventions(
      [
        row('c1', 'improved', 5),
        row('c1', 'improved', 5), // two technique interventions on one case
        row('c1', 'improved', 5, { typeCode: 'load_recovery' }),
        row('c2', 'no_change', 9, { ageBand: 'U16' }),
      ],
      1,
    );
    expect(cells.map((c) => [c.typeCode, c.ageBand, c.cases])).toEqual([
      ['load_recovery', 'U14', 1],
      ['technique', 'U14', 1],
      ['technique', 'U16', 1],
    ]);
  });
});
