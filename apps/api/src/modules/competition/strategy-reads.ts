import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import { createHmac } from 'node:crypto';
import type { PlanningMark, StrategyObjective } from '@khel/core';
import { athleteScope } from '../../policy/scope';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import { ValidationError } from '../../lib/errors';
import { preparationAssessments } from '../assessment/strategy-evidence';
import { activeSportEnrolment } from '../registry/strategy-cohort';

export function planningSubject(secret: string, position: string, meet: string, athlete: string) {
  return createHmac('sha256', secret).update([position, meet, athlete].join('/')).digest('hex').slice(0, 12);
}

export async function planningMarks(
  db: DbOrTx,
  policy: PolicyService,
  user: AuthUser,
  o: StrategyObjective,
  meet: { sportId: string; level: string; stream: string; startOn: string; ageCategories: string[] },
  secret: string,
  cutoff: string,
  includeCutoff = false,
  mode: 'scenario' | 'team' | 'personal' = 'scenario',
) {
  const events = await db.select().from(s.sportEvents).where(eq(s.sportEvents.sportId, meet.sportId));
  const [sport] = await db
    .select({ category: s.sports.category })
    .from(s.sports)
    .where(eq(s.sports.id, meet.sportId));
  if (!sport || sport.category === 'team')
    throw new ValidationError('This planner supports individual measured events');
  for (const c of o.categories)
    if (
      !events.some(
        (e) =>
          e.id === c.eventId &&
          e.unit !== 'rank' &&
          !['team', 'relay', 'bouts'].includes(e.disciplineGroup ?? ''),
      ) ||
      !meet.ageCategories.includes(c.ageCategory)
    )
      throw new ValidationError('Select an event and age category for this competition');
  const scopes = await Promise.all(
    (mode === 'personal'
      ? ['strategy.chat', 'portal.view', 'athletes.view']
      : [
          'strategy.plan',
          'athletes.view',
          'results.view',
          'competitions.view',
          ...(mode === 'team' ? ['strategy.chat'] : []),
        ]
    ).map(async (cap) => athleteScope(user, await policy.require(user, cap, db))),
  );
  const r = s.competitionResults,
    a = s.athletes,
    e = s.sportEvents,
    m = s.competitions;
  const rows = await db
    .select({
      athleteId: a.id,
      resultId: r.id,
      eventId: e.id,
      ageCategory: r.ageCategory,
      sex: a.sex,
      bornOn: a.dateOfBirth,
      value: r.performance,
      observedOn: m.endOn,
      unit: e.unit,
      direction: e.direction,
    })
    .from(r)
    .innerJoin(a, eq(a.id, r.athleteId))
    .innerJoin(e, eq(e.id, r.eventId))
    .innerJoin(m, eq(m.id, r.competitionId))
    .where(
      and(
        ...scopes,
        activeSportEnrolment(meet.sportId),
        eq(a.status, 'active'),
        isNull(a.deletedAt),
        isNull(a.paraClassification),
        sql`${a.consentPurposes} @> '["development_monitoring"]'::jsonb`,
        eq(m.status, 'approved'),
        isNull(m.deletedAt),
        eq(m.sportId, meet.sportId),
        sql`${m.level} = ${meet.level}`,
        eq(m.stream, meet.stream),
        includeCutoff ? sql`${m.endOn} <= ${cutoff}` : lt(m.endOn, cutoff),
        eq(r.verification, 'verified'),
        eq(r.round, 'final'),
        eq(r.superseded, 0),
        isNull(r.deletedAt),
        eq(r.unit, e.unit),
        inArray(
          e.id,
          o.categories.map((c) => c.eventId),
        ),
      ),
    )
    .limit(10001);
  if (rows.length > 10000) throw new ValidationError('Narrow the event selection to analyse this cohort');
  const codes = new Map(events.map((e) => [e.id, e.relatedTestCode]));
  const assessments = await preparationAssessments(
    db,
    scopes,
    [...new Set(rows.map((r) => r.athleteId))],
    [...new Set(o.categories.flatMap((c) => (codes.get(c.eventId) ? [codes.get(c.eventId)!] : [])))],
    cutoff,
  );
  const context = new Map(
    assessments.flatMap(({ athleteId, value, ...fields }) =>
      value === null ? [] : [[athleteId + '/' + fields.code, { ...fields, value }] as const],
    ),
  );
  return rows.flatMap((r): PlanningMark[] =>
    r.ageCategory && r.value !== null
      ? [
          {
            assessment: context.get(r.athleteId + '/' + codes.get(r.eventId)),
            subject: planningSubject(secret, user.positionId, o.competitionId, r.athleteId),
            resultId: r.resultId,
            eventId: r.eventId,
            ageCategory: r.ageCategory,
            sex: r.sex,
            bornOn: r.bornOn,
            value: r.value,
            observedOn: r.observedOn,
            unit: r.unit,
            direction: r.direction,
          },
        ]
      : [],
  );
}
