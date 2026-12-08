import { and, desc, eq, inArray, lte, ne, sql } from 'drizzle-orm';
import { adjustForMethod, type FeedbackSettings, type NormRow } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import type { ConfigService } from '../config/service';

/**
 * What instant feedback needs besides the result itself: config settings, the active norm table and the
 * athlete's previous result. The phone gets the same settings and norms in its reference pack.
 */
export class FeedbackContext {
  constructor(
    private readonly db: DbOrTx,
    private readonly config: ConfigService,
  ) {}

  retestWindowDays(ex: DbOrTx = this.db) {
    return this.config.getNumber('assessment.retest_window_days', ex);
  }

  async settings(ex: DbOrTx = this.db): Promise<FeedbackSettings> {
    const [outlier, percentile, hand, values] = await Promise.all([
      this.config.getNumber('assessment.outlier_typical_errors', ex),
      this.config.getNumber('assessment.exceptional_percentile', ex),
      this.config.get<Record<string, number>>('assessment.hand_timing_adjustment_s', ex),
      // Added in P09: a database seeded before then has no thresholds until the reference seed is rerun.
      this.config.get<Record<string, number>>('assessment.exceptional_values', ex).catch(() => ({})),
    ]);
    return {
      outlierTypicalErrors: outlier,
      exceptionalPercentile: percentile,
      handTiming: hand,
      exceptionalValues: values,
    };
  }

  /** Rows of the active norm version for these tests (empty until norms are fitted in the analytics phase). */
  async norms(testCodes: string[], ex: DbOrTx = this.db): Promise<NormRow[]> {
    if (!testCodes.length) return [];
    return ex
      .select({
        testCode: s.normTables.testCode,
        sex: s.normTables.sex,
        age: s.normTables.age,
        l: s.normTables.l,
        m: s.normTables.m,
        s: s.normTables.s,
        n: s.normTables.n,
        provisional: s.normTables.provisional,
      })
      .from(s.normTables)
      .innerJoin(s.normVersions, eq(s.normVersions.id, s.normTables.normVersionId))
      .where(and(eq(s.normVersions.isActive, true), inArray(s.normTables.testCode, testCodes)));
  }

  /**
   * The athlete's latest valid result of a test on or before a date, on the electronic-timing scale. The
   * result being corrected is left out, so a correction is compared with the result before it.
   */
  async previous(
    athleteId: string,
    testCode: string,
    onOrBefore: string,
    exclude: string[],
    handTiming: Readonly<Record<string, number>>,
    ex: DbOrTx = this.db,
  ): Promise<number | null> {
    const r = s.results;
    const conds = [
      eq(r.athleteId, athleteId),
      eq(r.testCode, testCode),
      eq(r.status, 'valid'),
      eq(r.superseded, false),
      lte(r.measuredOn, onOrBefore),
      sql`${r.value} is not null`,
      ...exclude.map((id) => ne(r.id, id)),
    ];
    const [row] = await ex
      .select({ value: r.value, method: r.method, decimals: s.testVersions.decimals })
      .from(r)
      .innerJoin(s.testVersions, eq(s.testVersions.id, r.testVersionId))
      .where(and(...conds))
      .orderBy(desc(r.measuredOn), desc(r.createdAt))
      .limit(1);
    return row ? adjustForMethod(row.value!, row.method, testCode, handTiming, row.decimals) : null;
  }
}
