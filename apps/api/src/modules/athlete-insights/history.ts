import { and, asc, desc, eq, gte, isNull, lte } from 'drizzle-orm';
import { athleteSessionLoad } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

export interface HistoryRange {
  from?: string;
  to?: string;
}

/** Training and assessment history for the athlete profile (P11-T03). */
export class AthleteHistory {
  constructor(
    private readonly db: Db,
    private readonly policy: PolicyService,
  ) {}

  /** Sessions the athlete was marked in, newest first, with their attendance, RPE and load. */
  async training(user: AuthUser, athleteId: string, q: HistoryRange & { limit: number }) {
    await this.policy.assertAthlete(user, 'training.view', athleteId);
    const ts = s.trainingSessions;
    const at = s.attendance;
    const where = [eq(at.athleteId, athleteId), isNull(ts.deletedAt), isNull(at.deletedAt)];
    if (q.from) where.push(gte(ts.sessionDate, q.from));
    if (q.to) where.push(lte(ts.sessionDate, q.to));
    const rows = await this.db
      .select({
        sessionId: ts.id,
        sessionDate: ts.sessionDate,
        squadId: ts.squadId,
        squadName: s.squads.name,
        typeTags: ts.typeTags,
        actualMinutes: ts.actualMinutes,
        squadRpe: ts.squadRpe,
        status: at.status,
        reason: at.reason,
        rpe: at.rpe,
      })
      .from(at)
      .innerJoin(ts, eq(ts.id, at.sessionId))
      .innerJoin(s.squads, eq(s.squads.id, ts.squadId))
      .where(and(...where))
      .orderBy(desc(ts.sessionDate), desc(ts.startTime))
      .limit(q.limit);
    return rows.map((r) => ({
      ...r,
      load: athleteSessionLoad({ status: r.status, rpe: r.rpe }, r),
    }));
  }

  /** Every valid, current result per test across all test days, with its percentile when normed. */
  async assessments(user: AuthUser, athleteId: string, q: HistoryRange & { testCode?: string }) {
    await this.policy.assertAthlete(user, 'results.view', athleteId);
    const r = s.results;
    const where = [
      eq(r.athleteId, athleteId),
      eq(r.status, 'valid'),
      eq(r.superseded, false),
      isNull(r.deletedAt),
    ];
    if (q.testCode) where.push(eq(r.testCode, q.testCode));
    if (q.from) where.push(gte(r.measuredOn, q.from));
    if (q.to) where.push(lte(r.measuredOn, q.to));
    const rows = await this.db
      .select({
        resultId: r.id,
        testCode: r.testCode,
        nameEn: s.testVersions.nameEn,
        nameHi: s.testVersions.nameHi,
        unit: s.testVersions.unit,
        direction: s.testVersions.direction,
        decimals: s.testVersions.decimals,
        isGrowth: s.testVersions.isGrowth,
        value: r.value,
        method: r.method,
        measuredOn: r.measuredOn,
        eventId: r.eventId,
        eventName: s.assessmentEvents.name,
        percentile: s.derivedScores.percentile,
        provisional: s.derivedScores.provisional,
      })
      .from(r)
      .innerJoin(s.testVersions, eq(s.testVersions.id, r.testVersionId))
      .leftJoin(s.assessmentEvents, eq(s.assessmentEvents.id, r.eventId))
      .leftJoin(s.derivedScores, eq(s.derivedScores.resultId, r.id))
      .where(and(...where))
      .orderBy(asc(r.testCode), asc(r.measuredOn));
    const byTest = new Map<string, { meta: (typeof rows)[number]; points: typeof rows }>();
    for (const row of rows) {
      const t = byTest.get(row.testCode) ?? { meta: row, points: [] };
      t.meta = row; // the latest version's names and unit
      t.points.push(row);
      byTest.set(row.testCode, t);
    }
    return [...byTest.values()].map(({ meta, points }) => ({
      testCode: meta.testCode,
      nameEn: meta.nameEn,
      nameHi: meta.nameHi,
      unit: meta.unit,
      direction: meta.direction,
      decimals: meta.decimals,
      isGrowth: meta.isGrowth,
      points: points.map((p) => ({
        resultId: p.resultId,
        measuredOn: p.measuredOn,
        value: p.value,
        method: p.method,
        eventId: p.eventId,
        eventName: p.eventName,
        percentile: p.percentile,
        provisional: p.provisional,
      })),
    }));
  }
}
