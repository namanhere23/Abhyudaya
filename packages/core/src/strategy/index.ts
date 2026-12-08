import { z } from 'zod';

export const awardCategory = z
  .object({
    eventId: z.uuid(),
    ageCategory: z.string().trim().min(1).max(40),
    sex: z.enum(['F', 'M', 'X']),
    entryLimit: z.number().int().min(0).max(100),
    awards: z.number().int().min(0).max(100),
    reference: z.number().finite().positive().nullable(),
    source: z.string().trim().min(1).max(180),
    // Birth-date limits are the organizer's rule on the meet's eligibility date.
    bornFrom: z.iso.date(),
    bornThrough: z.iso.date(),
    camp: z
      .object({
        coachId: z.uuid(),
        facilityId: z.uuid(),
        on: z.iso.date(),
        capacity: z.number().int().min(0).max(1000),
        closed: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((c) => c.bornFrom <= c.bornThrough, 'Invalid birth-date range');
export const strategyObjective = z
  .object({
    competitionId: z.uuid(),
    target: z.number().int().min(1).max(1000),
    programComplete: z.boolean(),
    preparationSlots: z.number().int().min(0).max(1000),
    categories: z.array(awardCategory).min(1).max(64),
  })
  .strict()
  .refine(
    (o) => new Set(o.categories.map(categoryKey)).size === o.categories.length,
    'Duplicate award category',
  )
  .refine((o) => {
    const coaches = new Set<string>(),
      venues = new Set<string>();
    for (const { camp } of o.categories) {
      if (!camp || camp.closed) continue;
      const coach = camp.on + '/' + camp.coachId,
        venue = camp.on + '/' + camp.facilityId;
      if (coaches.has(coach) || venues.has(venue)) return false;
      coaches.add(coach);
      venues.add(venue);
    }
    return true;
  }, 'A coach or facility can host one preparation camp per day');
export type AwardCategory = z.infer<typeof awardCategory>;
export type StrategyObjective = z.infer<typeof strategyObjective>;
export function categoryKey(c: Pick<AwardCategory, 'eventId' | 'ageCategory' | 'sex'>) {
  return JSON.stringify([c.eventId, c.ageCategory, c.sex]);
}
export interface PreparationAssessment {
  code: string;
  resultId: string;
  value: number;
  unit: string;
  on: string;
  method: string;
}
export interface PlanningMark {
  assessment?: PreparationAssessment;
  subject: string;
  resultId: string;
  eventId: string;
  ageCategory: string;
  sex: string;
  bornOn: string;
  value: number;
  observedOn: string;
  unit: string;
  direction: 'higher' | 'lower';
}
export interface Opportunity {
  assessment?: PreparationAssessment;
  subject: string;
  resultId: string;
  observedOn: string;
  value: number;
  unit: string;
  observations: number;
  previous: { value: number; observedOn: string; resultId: string; improvement: number } | null;
  shortfall: number | null;
  status: 'at_reference' | 'below_reference' | 'needs_reference';
  allocated: boolean;
}
/** The ceiling is a rules-only upper bound. Preparation slots are fungible scenario inputs. */
export function analyseStrategy(
  o: StrategyObjective,
  marks: readonly PlanningMark[],
  coverage?: ReadonlyMap<string, number>,
) {
  let slots = o.preparationSlots;
  let bound = 0;

  // Category order encodes the planner's explicit preparation priority.
  const categories = o.categories.map((c) => {
    const categoryBound = Math.min(c.entryLimit, c.awards);
    bound += categoryBound;
    const latest = new Map<string, PlanningMark>();
    const history = new Map<string, Map<string, PlanningMark>>();
    for (const m of marks) {
      if (
        m.eventId !== c.eventId ||
        m.ageCategory !== c.ageCategory ||
        m.sex !== c.sex ||
        m.bornOn < c.bornFrom ||
        m.bornOn > c.bornThrough ||
        !Number.isFinite(m.value)
      )
        continue;
      const dates = history.get(m.subject) ?? new Map<string, PlanningMark>();
      const existing = dates.get(m.observedOn);
      if (!existing || m.resultId > existing.resultId) dates.set(m.observedOn, m);
      history.set(m.subject, dates);
      const prev = latest.get(m.subject);
      if (
        !prev ||
        m.observedOn > prev.observedOn ||
        (m.observedOn === prev.observedOn && m.resultId > prev.resultId)
      )
        latest.set(m.subject, m);
    }
    const rows: Opportunity[] = Array.from(latest.values(), (m) => {
      const shortfall =
        c.reference === null
          ? null
          : Number(((c.reference - m.value) * (m.direction === 'higher' ? 1 : -1)).toFixed(6));
      const dates = history.get(m.subject)!;
      const prior = [...dates.values()]
        .filter((x) => x.observedOn < m.observedOn)
        .sort((a, b) => b.observedOn.localeCompare(a.observedOn))[0];
      const previous = prior
        ? {
            value: prior.value,
            observedOn: prior.observedOn,
            resultId: prior.resultId,
            improvement: Number(((m.value - prior.value) * (m.direction === 'higher' ? 1 : -1)).toFixed(6)),
          }
        : null;
      return {
        assessment: m.assessment,
        subject: m.subject,
        resultId: m.resultId,
        observedOn: m.observedOn,
        value: m.value,
        unit: m.unit,
        shortfall,
        observations: dates.size,
        previous,
        status:
          shortfall === null
            ? ('needs_reference' as const)
            : shortfall <= 0
              ? ('at_reference' as const)
              : ('below_reference' as const),
        allocated: false,
      };
    }).sort((a, b) => (a.shortfall ?? 0) - (b.shortfall ?? 0) || a.subject.localeCompare(b.subject));
    return { category: c, categoryBound, rows, registered: coverage?.get(categoryKey(c)) ?? null };
  });
  // Bipartite matching between category capacity and an athlete's available camp day.
  // An augmenting path can move an earlier category to its reserve without costing it a place.
  const assigned = new Map<string, { index: number; row: Opportunity }>();
  function place(index: number, visited: Set<number>): boolean {
    if (visited.has(index)) return false;
    visited.add(index);
    const { category, rows } = categories[index]!;
    const candidates = rows.filter((row) => row.shortfall !== null && !row.allocated);
    const key = (row: Opportunity) => row.subject + '/' + (category.camp?.on ?? 'category-' + index);
    const take = (row: Opportunity) => {
      const old = assigned.get(key(row));
      if (old) old.row.allocated = false;
      assigned.set(key(row), { index, row });
      row.allocated = true;
      return true;
    };
    for (const row of candidates) if (!assigned.has(key(row))) return take(row);
    for (const row of candidates) {
      const old = assigned.get(key(row));
      if (old && place(old.index, visited)) return take(row);
    }
    return false;
  }
  for (const [index, { category }] of categories.entries()) {
    const cap = category.camp
      ? Math.min(category.entryLimit, category.camp.closed ? 0 : category.camp.capacity)
      : category.entryLimit;
    for (let n = 0; n < cap && slots > 0; n++) {
      if (!place(index, new Set())) break;
      slots--;
    }
  }
  return {
    target: o.target,
    programBound: bound,
    ceiling: o.programComplete ? bound : null,
    deficit: o.programComplete ? Math.max(0, o.target - bound) : null,
    allocated: o.preparationSlots - slots,
    unusedSlots: slots,
    categories,
    forecast: { status: 'unavailable' as const, reason: 'unvalidated_field' as const },
  };
}
export type StrategyReport = ReturnType<typeof analyseStrategy>;
