import { describe, it, expect } from 'vitest';
import { analyseStrategy, type StrategyObjective, type PlanningMark } from './index';
import { strategyIntent } from './intent';
const category = {
  eventId: 'e',
  ageCategory: 'U18',
  sex: 'F' as const,
  entryLimit: 2,
  awards: 3,
  reference: 12,
  source: 'organizer',
  bornFrom: '2009-01-01',
  bornThrough: '2012-12-31',
};
const objective: StrategyObjective = {
  competitionId: 'm',
  target: 10,
  preparationSlots: 1,
  programComplete: true,
  categories: [category],
};
const mark: PlanningMark = {
  subject: 'A',
  resultId: 'r',
  eventId: 'e',
  ageCategory: 'U18',
  sex: 'F',
  bornOn: '2010-05-05',
  value: 12.2,
  observedOn: '2026-04-10',
  unit: 's',
  direction: 'lower',
};
describe('competition planning', () => {
  it('separates the legal bound, actual capacity and evidence shortfall', () => {
    const r = analyseStrategy(objective, [
      mark,
      { ...mark, observedOn: '2026-01-01', value: 10 },
      { ...mark, subject: 'B', value: 11.9 },
      { ...mark, subject: 'C', bornOn: '2008-01-01' },
    ]);
    expect(r.ceiling).toBe(2);
    expect(r.deficit).toBe(8);
    expect(r.categories[0]!.rows.map((x) => [x.subject, x.shortfall, x.allocated])).toEqual([
      ['B', -0.1, true],
      ['A', 0.2, false],
    ]);
    expect(analyseStrategy({ ...objective, preparationSlots: 0 }, [mark])).toMatchObject({
      ceiling: 2,
      allocated: 0,
    });
  });
  it('reassigns a reserve to fill two camps on a shared day and respects a closure', () => {
    const camp = { coachId: 'c1', facilityId: 'f1', on: '2026-12-10', capacity: 1, closed: false };
    const a = { ...category, camp },
      b = { ...category, eventId: 'second', camp: { ...camp, coachId: 'c2', facilityId: 'f2' } };
    const marks = [mark, { ...mark, subject: 'B', value: 13 }, { ...mark, eventId: 'second' }];
    const plan = { ...objective, categories: [a, b], preparationSlots: 2 };
    const r = analyseStrategy(plan, marks);
    expect(r.allocated).toBe(2);
    expect(r.categories.map((c) => c.rows.find((x) => x.allocated)?.subject)).toEqual(['B', 'A']);
    expect(
      analyseStrategy({ ...plan, categories: [a, { ...b, camp: { ...b.camp, closed: true } }] }, marks)
        .allocated,
    ).toBe(1);
  });
  it('withholds unsupported results', () => {
    const r = analyseStrategy(
      { ...objective, programComplete: false, categories: [{ ...category, reference: null }] },
      [mark],
    );
    expect(r).toMatchObject({ ceiling: null, allocated: 0, forecast: { status: 'unavailable' } });
  });
  it('handles Hindi numbers and asks for clarification on ambiguous edits', () => {
    expect(strategyIntent('लक्ष्य १० पदक और २ स्लॉट')).toMatchObject({ target: 10, slots: 2 });
    expect(strategyIntent('2 or 3 medals and 4 medals')).toBeNull();
    expect(strategyIntent('add 3 slots')).toBeNull();
    expect(strategyIntent('2 or 3 slots')).toBeNull();
    expect(strategyIntent('-5 slots')).toBeNull();
    expect(strategyIntent('वर्ग २ का शिविर बंद करें')).toMatchObject({ category: 2, campChange: true });
  });
});
