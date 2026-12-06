import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { canonicalJson, istToday, type TestVersionInput } from '@khel/core';
import { schema as s, type DbOrTx } from '@khel/db';
import { NotFoundError, RuleViolationError } from '../../lib/errors';
import type { AuditService } from '../../plugins/audit';
import type { AuthUser } from '../../policy/types';

export type TestVersionRow = typeof s.testVersions.$inferSelect;

/** Fields a test version is compared on to decide whether an edit changed anything. */
const DEFINITION_FIELDS = [
  'nameEn',
  'nameHi',
  'quality',
  'unit',
  'direction',
  'decimals',
  'protocolEn',
  'protocolHi',
  'equipment',
  'attempts',
  'scoringRule',
  'plausibility',
  'typicalError',
  'minAge',
  'maxAge',
  'sportCodes',
  'methods',
  'isGrowth',
] as const;

/** Key order does not matter: jsonb columns come back with their keys reordered. */
const same = (a: unknown, b: unknown) => canonicalJson(a ?? null) === canonicalJson(b ?? null);

/**
 * The versioned test library and batteries (FR-ASM-01, FR-ASM-02). Definitions are reference data: the
 * reference seed loads the defaults and the console edits them. An edit is a new version; results keep the
 * version they were measured with.
 */
export class TestLibrary {
  constructor(
    private readonly db: DbOrTx,
    private readonly audit: AuditService,
  ) {}

  /** Current version of every test, in library order. */
  async list(ex: DbOrTx = this.db) {
    const rows = await ex
      .select({ v: s.testVersions, active: s.tests.active })
      .from(s.testVersions)
      .innerJoin(
        s.tests,
        and(eq(s.tests.id, s.testVersions.testId), eq(s.tests.currentVersion, s.testVersions.version)),
      )
      .orderBy(asc(s.testVersions.sortOrder), asc(s.testVersions.testCode));
    return rows.map((r) => ({ ...r.v, active: r.active }));
  }

  /** A test's current definition and its version history. */
  async get(testCode: string, ex: DbOrTx = this.db) {
    const [test] = await ex.select().from(s.tests).where(eq(s.tests.code, testCode));
    if (!test) throw new NotFoundError('Test');
    const versions = await ex
      .select()
      .from(s.testVersions)
      .where(eq(s.testVersions.testId, test.id))
      .orderBy(desc(s.testVersions.version));
    const counts = await ex
      .select({ testVersionId: s.results.testVersionId, n: sql<number>`count(*)::int` })
      .from(s.results)
      .where(eq(s.results.testCode, testCode))
      .groupBy(s.results.testVersionId);
    const used = new Map(counts.map((c) => [c.testVersionId, c.n]));
    const current = versions.find((v) => v.version === test.currentVersion)!;
    return {
      current: { ...current, active: test.active },
      versions: versions.map((v) => ({
        id: v.id,
        version: v.version,
        validFrom: v.validFrom,
        createdAt: v.createdAt.toISOString(),
        results: used.get(v.id) ?? 0,
      })),
    };
  }

  /** Saves an edited definition as the next version. An edit that changes nothing is refused. */
  async saveVersion(user: AuthUser, testCode: string, input: TestVersionInput, tx: DbOrTx) {
    const [test] = await tx.select().from(s.tests).where(eq(s.tests.code, testCode)).for('update');
    if (!test) throw new NotFoundError('Test');
    const [current] = await tx
      .select()
      .from(s.testVersions)
      .where(and(eq(s.testVersions.testId, test.id), eq(s.testVersions.version, test.currentVersion)));
    const { reason, ...definition } = input;
    const changed = DEFINITION_FIELDS.filter((f) => !same(current![f], definition[f]));
    if (!changed.length)
      throw new RuleViolationError(
        'no_change',
        'Nothing in the definition changed, so no new version was made',
      );

    const version = test.currentVersion + 1;
    const [row] = await tx
      .insert(s.testVersions)
      .values({
        ...definition,
        equipment: definition.equipment ?? null,
        testId: test.id,
        testCode,
        version,
        videoKind: current!.videoKind,
        sortOrder: current!.sortOrder,
        validFrom: istToday(),
        createdBy: user.userId,
      })
      .returning();
    await tx
      .update(s.tests)
      .set({ currentVersion: version, updatedAt: new Date() })
      .where(eq(s.tests.id, test.id));
    await this.audit.append(
      {
        actorUserId: user.userId,
        actorRole: user.role,
        action: 'test.version',
        objectType: 'test',
        objectId: test.id,
        details: {
          testCode,
          version,
          reason,
          changes: Object.fromEntries(changed.map((f) => [f, { from: current![f], to: definition[f] }])),
        },
      },
      tx,
    );
    return row!;
  }

  /** Active batteries with their tests in order, highest priority first. */
  async batteries(ex: DbOrTx = this.db) {
    const [rows, links] = await Promise.all([
      ex
        .select({
          b: s.batteries,
          sportCode: s.sports.code,
          sportName: s.sports.name,
          sportNameHi: s.sports.nameHi,
        })
        .from(s.batteries)
        .leftJoin(s.sports, eq(s.sports.id, s.batteries.sportId))
        .where(eq(s.batteries.active, true))
        .orderBy(desc(s.batteries.priority), asc(s.batteries.code)),
      ex.select().from(s.batteryTests).orderBy(asc(s.batteryTests.sortOrder)),
    ]);
    return rows.map((r) => ({
      ...r.b,
      sportCode: r.sportCode,
      sportName: r.sportName,
      sportNameHi: r.sportNameHi,
      tests: links.filter((l) => l.batteryId === r.b.id).map((l) => l.testCode),
    }));
  }
}
