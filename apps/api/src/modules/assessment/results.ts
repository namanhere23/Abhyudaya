import { and, asc, desc, eq } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import type { PolicyService } from '../../policy/service';
import type { AuthUser } from '../../policy/types';

const r = s.results;

/** An athlete's results, newest first, with corrected rows marked so the history stays complete. */
export class ResultReads {
  constructor(
    private readonly db: DbOrTx,
    private readonly policy: PolicyService,
  ) {}

  async forAthlete(user: AuthUser, athleteId: string, testCode?: string) {
    await this.policy.assertAthlete(user, 'results.view', athleteId);
    const rows = await this.db
      .select({
        id: r.id,
        eventId: r.eventId,
        testCode: r.testCode,
        testVersion: s.testVersions.version,
        testName: s.testVersions.nameEn,
        testNameHi: s.testVersions.nameHi,
        direction: s.testVersions.direction,
        attempts: r.attempts,
        value: r.value,
        unit: r.unit,
        method: r.method,
        measuredOn: r.measuredOn,
        status: r.status,
        statusReason: r.statusReason,
        exceptional: r.exceptional,
        verification: r.verification,
        hasEvidence: r.evidenceFileId,
        confirmedOutlier: r.confirmedOutlier,
        supersedesId: r.supersedesId,
        superseded: r.superseded,
        createdAt: r.createdAt,
      })
      .from(r)
      .innerJoin(s.testVersions, eq(s.testVersions.id, r.testVersionId))
      .where(and(eq(r.athleteId, athleteId), testCode ? eq(r.testCode, testCode) : undefined))
      .orderBy(desc(r.measuredOn), asc(s.testVersions.sortOrder), desc(r.createdAt))
      .limit(1000);
    return rows.map((x) => ({
      ...x,
      hasEvidence: x.hasEvidence !== null,
      createdAt: x.createdAt.toISOString(),
    }));
  }
}
