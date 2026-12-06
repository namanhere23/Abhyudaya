import { and, asc, eq, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import { adjustForMethod, decimalAge, type AthleteFacts, type InjuryFact, type ResultFact } from '@khel/core';
import type { DatedMark } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';

export interface AthleteRow {
  id: string;
  sex: string;
  dateOfBirth: string;
  institutionId: string | null;
  sportId: string | null;
  sportCode: string | null;
}

/** Athletes in the run: live records that are not merged away; all of them when `ids` is null. */
export async function loadAthletes(ex: DbOrTx, ids: string[] | null): Promise<AthleteRow[]> {
  const a = s.athletes;
  const conds: SQL[] = [isNull(a.deletedAt), ne(a.status, 'merged')];
  if (ids) {
    if (!ids.length) return [];
    conds.push(inArray(a.id, ids));
  }
  const rows = await ex
    .select({
      id: a.id,
      sex: a.sex,
      dateOfBirth: a.dateOfBirth,
      institutionId: a.primaryInstitutionId,
      // Column names are written out in full: drizzle prints a bare "id" here, which the subquery would read as e.id.
      sportId: sql<string | null>`(select e.sport_id from enrolments e where e.athlete_id = athletes.id
        and e.status = 'active' and e.deleted_at is null order by e.is_primary desc, e.start_on desc limit 1)`,
    })
    .from(a)
    .where(and(...conds))
    .orderBy(asc(a.id));
  const sports = await ex.select({ id: s.sports.id, code: s.sports.code }).from(s.sports);
  const code = new Map(sports.map((x) => [x.id, x.code]));
  return rows.map((r) => ({ ...r, sportCode: r.sportId ? (code.get(r.sportId) ?? null) : null }));
}

export interface LoadedResult extends ResultFact {
  athleteId: string;
  eventId: string | null;
  decimals: number;
  rawValue: number;
  createdAt: Date;
  verification: string;
  exceptional: boolean;
}

/** Valid, current results on the electronic-timing scale (FR-ASM-03), oldest first. */
export async function loadResults(
  ex: DbOrTx,
  ids: string[] | null,
  handTiming: Readonly<Record<string, number>>,
): Promise<LoadedResult[]> {
  const r = s.results;
  const conds: SQL[] = [eq(r.status, 'valid'), eq(r.superseded, false), sql`${r.value} is not null`];
  if (ids) conds.push(inArray(r.athleteId, ids));
  const rows = await ex
    .select({
      id: r.id,
      athleteId: r.athleteId,
      eventId: r.eventId,
      testCode: r.testCode,
      measuredOn: r.measuredOn,
      value: r.value,
      method: r.method,
      createdAt: r.createdAt,
      verification: r.verification,
      exceptional: r.exceptional,
      direction: s.testVersions.direction,
      typicalError: s.testVersions.typicalError,
      decimals: s.testVersions.decimals,
      isGrowth: s.testVersions.isGrowth,
    })
    .from(r)
    .innerJoin(s.testVersions, eq(s.testVersions.id, r.testVersionId))
    .where(and(...conds))
    .orderBy(asc(r.measuredOn), asc(r.id));
  return rows.map((x) => ({
    ...x,
    rawValue: x.value!,
    value: adjustForMethod(x.value!, x.method, x.testCode, handTiming, x.decimals),
  }));
}

/** Injuries and attendance marks per athlete. */
export async function loadHistory(ex: DbOrTx, ids: string[] | null) {
  const i = s.injuries;
  const injuries = await ex
    .select({
      athleteId: i.athleteId,
      occurredOn: i.occurredOn,
      returnedOn: i.returnedOn,
      expectedReturnOn: i.expectedReturnOn,
      trainingImpact: i.trainingImpact,
    })
    .from(i)
    .where(and(isNull(i.deletedAt), ids ? inArray(i.athleteId, ids) : undefined));
  const at = s.attendance;
  const marks = await ex
    .select({ athleteId: at.athleteId, sessionDate: s.trainingSessions.sessionDate, status: at.status })
    .from(at)
    .innerJoin(s.trainingSessions, eq(s.trainingSessions.id, at.sessionId))
    .where(
      and(
        isNull(at.deletedAt),
        isNull(s.trainingSessions.deletedAt),
        ids ? inArray(at.athleteId, ids) : undefined,
      ),
    );
  const group = <T extends { athleteId: string }>(xs: T[]) => {
    const m = new Map<string, T[]>();
    for (const x of xs) {
      const g = m.get(x.athleteId);
      if (g) g.push(x);
      else m.set(x.athleteId, [x]);
    }
    return m;
  };
  return { injuries: group(injuries), attendance: group(marks) };
}

/** Assembles each athlete's pipeline input. */
export function athleteFacts(
  athlete: AthleteRow,
  results: readonly LoadedResult[],
  injuries: readonly (InjuryFact & { athleteId: string })[],
  attendance: readonly (DatedMark & { athleteId: string })[],
  asOf: string,
): AthleteFacts {
  return {
    athleteId: athlete.id,
    sex: athlete.sex,
    dateOfBirth: athlete.dateOfBirth,
    sportCode: athlete.sportCode,
    results,
    injuries,
    attendance,
    asOf,
  };
}

/** Norm-fitting samples: one per result, with the athlete's sex and decimal age on the day. */
export function normSamples(athletes: readonly AthleteRow[], results: readonly LoadedResult[]) {
  const by = new Map(athletes.map((a) => [a.id, a]));
  return results.flatMap((r) => {
    const a = by.get(r.athleteId);
    if (!a) return [];
    return [
      {
        athleteId: r.athleteId,
        testCode: r.testCode,
        sex: a.sex,
        age: decimalAge(a.dateOfBirth, r.measuredOn),
        value: r.value,
      },
    ];
  });
}
