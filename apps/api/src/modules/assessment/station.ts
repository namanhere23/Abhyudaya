import { and, asc, desc, eq, inArray, lte, sql, type SQL } from 'drizzle-orm';
import { adjustForMethod, decimalAge, resolveBattery } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';
import type { ConsentService } from '../registry/consent';
import type { FeedbackContext } from './context';
import type { AssessmentEvents } from './events';
import type { TestLibrary } from './library';

type ResultRow = typeof s.results.$inferSelect;

export type StationResult = Pick<
  ResultRow,
  | 'id'
  | 'testVersionId'
  | 'attempts'
  | 'value'
  | 'method'
  | 'measuredOn'
  | 'status'
  | 'statusReason'
  | 'exceptional'
  | 'verification'
  | 'confirmedOutlier'
  | 'supersedesId'
>;

const a = s.athletes;

/**
 * Everything a test-day station needs in one read (FR-ASM-03): the event, each athlete's battery, the test
 * definitions, results already entered, each athlete's previous result per test, and the settings and norms
 * that instant feedback uses. The web station and the phone compute feedback from this with `@khel/core`.
 */
export class TestStation {
  constructor(
    private readonly db: DbOrTx,
    private readonly policy: PolicyService,
    private readonly consent: ConsentService,
    private readonly events: AssessmentEvents,
    private readonly library: TestLibrary,
    private readonly context: FeedbackContext,
  ) {}

  async load(user: AuthUser, eventId: string) {
    const event = await this.events.get(user, eventId);
    const [eventRow] = await this.db
      .select({ sportId: s.squads.sportId })
      .from(s.assessmentEvents)
      .leftJoin(s.squads, eq(s.squads.id, s.assessmentEvents.squadId))
      .where(eq(s.assessmentEvents.id, eventId));
    const day = event.heldOn ?? event.scheduledOn;

    const inScope = await this.policy.athleteFilter(user, 'results.view');
    const roster: SQL = event.squadId
      ? sql`${a.id} in (select e.athlete_id from enrolments e where e.squad_id = ${event.squadId}
          and e.status = 'active' and e.deleted_at is null)`
      : eq(a.primaryInstitutionId, event.institutionId);
    const people = await this.db
      .select({
        id: a.id,
        humanId: a.humanId,
        nameEn: a.nameEn,
        nameHi: a.nameHi,
        sex: a.sex,
        dateOfBirth: a.dateOfBirth,
        sportId: a.primarySportId,
        consentPurposes: a.consentPurposes,
      })
      .from(a)
      .where(and(roster, eq(a.status, 'active'), sql`${a.deletedAt} is null`, inScope))
      .orderBy(asc(a.nameEn));

    const [allBatteries, tests, canCapture, settings, retestWindowDays] = await Promise.all([
      this.library.batteries(),
      this.library.list(),
      this.consent.capturePredicate('result'),
      this.context.settings(),
      this.context.retestWindowDays(),
    ]);
    const fixed = event.batteryId ? (allBatteries.find((b) => b.id === event.batteryId) ?? null) : null;
    const assigned = people.map((p) => {
      const age = decimalAge(p.dateOfBirth, day);
      const battery =
        fixed ??
        resolveBattery(allBatteries, { age, sex: p.sex, sportId: eventRow?.sportId ?? p.sportId ?? null });
      return { ...p, age: Math.round(age * 100) / 100, batteryId: battery?.id ?? null };
    });
    const usedBatteries = allBatteries.filter((b) => assigned.some((p) => p.batteryId === b.id));
    const codes = [...new Set(usedBatteries.flatMap((b) => b.tests))];
    const ids = people.map((p) => p.id);

    const [entered, history, norms] = await Promise.all([
      ids.length
        ? this.db
            .select()
            .from(s.results)
            .where(and(eq(s.results.eventId, eventId), eq(s.results.superseded, false)))
            .orderBy(asc(s.results.createdAt))
        : [],
      ids.length && codes.length
        ? this.db
            .select({
              athleteId: s.results.athleteId,
              testCode: s.results.testCode,
              value: s.results.value,
              method: s.results.method,
              eventId: s.results.eventId,
            })
            .from(s.results)
            .where(
              and(
                inArray(s.results.athleteId, ids),
                inArray(s.results.testCode, codes),
                eq(s.results.status, 'valid'),
                eq(s.results.superseded, false),
                lte(s.results.measuredOn, day),
                sql`${s.results.value} is not null`,
                sql`${s.results.eventId} is distinct from ${eventId}`,
              ),
            )
            .orderBy(desc(s.results.measuredOn), desc(s.results.createdAt))
        : [],
      this.context.norms(codes),
    ]);
    const decimals = new Map(tests.map((t) => [t.testCode, t.decimals]));

    return {
      event,
      retestWindowDays,
      tests: tests.filter((t) => codes.includes(t.testCode)),
      batteries: usedBatteries.map((b) => ({
        id: b.id,
        code: b.code,
        nameEn: b.nameEn,
        nameHi: b.nameHi,
        tests: b.tests,
      })),
      settings,
      norms,
      athletes: assigned.map(({ consentPurposes, sportId: _sport, ...p }) => {
        const previous: Record<string, number> = {};
        for (const h of history)
          if (h.athleteId === p.id && previous[h.testCode] === undefined)
            previous[h.testCode] = adjustForMethod(
              h.value!,
              h.method,
              h.testCode,
              settings.handTiming,
              decimals.get(h.testCode) ?? 2,
            );
        const results: Record<string, StationResult> = {};
        for (const r of entered)
          if (r.athleteId === p.id)
            results[r.testCode] = {
              id: r.id,
              testVersionId: r.testVersionId,
              attempts: r.attempts,
              value: r.value,
              method: r.method,
              measuredOn: r.measuredOn,
              status: r.status,
              statusReason: r.statusReason,
              exceptional: r.exceptional,
              verification: r.verification,
              confirmedOutlier: r.confirmedOutlier,
              supersedesId: r.supersedesId,
            };
        return { ...p, canRecord: canCapture(consentPurposes), previous, results };
      }),
    };
  }
}
