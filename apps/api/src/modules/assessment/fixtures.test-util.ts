import { and, eq, sql } from 'drizzle-orm';
import { istToday, uuidv7 } from '@khel/core';
import { schema as s } from '@khel/db';
import type { Harness } from '../../test/harness';
import { trainingWorld, type TrainingWorld } from '../training/fixtures.test-util';

export interface AssessmentWorld extends TrainingWorld {
  /** The district officer over the squad's institution (verifies exceptional results). */
  district: { token: string };
  sportsScientist: { token: string };
}

/** The training world plus the district officer above it and a state sports scientist. */
export async function assessmentWorld(h: Harness): Promise<AssessmentWorld> {
  const w = await trainingWorld(h);
  const [inst] = await h.handle.db
    .select({ districtId: s.institutions.districtId })
    .from(s.institutions)
    .where(eq(s.institutions.id, w.institutionId));
  const district = await h.tokenFor(
    'district_officer',
    and(eq(s.positions.scopeLevel, 'district'), eq(s.positions.scopeId, inst!.districtId)),
  );
  return {
    ...w,
    district: { token: district.token },
    sportsScientist: { token: (await h.tokenFor('sports_scientist')).token },
  };
}

export async function createEvent(h: Harness, token: string, body: Record<string, unknown>) {
  const id = uuidv7();
  const res = await h.inject('POST', '/api/v1/assessments/events', {
    token,
    body: { id, scheduledOn: istToday(), timingMethod: 'electronic', ...body },
  });
  return { id, res, event: res.json() as { id: string; status: string; version: number } };
}

/** The current version id of a test. */
export async function testVersionId(h: Harness, code: string) {
  const rows = (await h.handle.db.execute(sql`
    select tv.id from test_versions tv join tests t on t.id = tv.test_id and t.current_version = tv.version
    where tv.test_code = ${code}`)) as unknown as { rows: { id: string }[] };
  return rows.rows[0]!.id;
}

export function resultBody(
  athleteId: string,
  testVersion: string,
  attempts: number[],
  over: Record<string, unknown> = {},
) {
  return {
    id: uuidv7(),
    athleteId,
    testVersionId: testVersion,
    attempts,
    method: 'electronic',
    measuredOn: istToday(),
    ...over,
  };
}

/** Makes an active norm version for one test so results get percentiles (norms are fitted in P10). */
export async function activeNorm(h: Harness, testCode: string, m: number, sd: number) {
  const [v] = await h.handle.db
    .insert(s.normVersions)
    .values({ code: `TEST-${uuidv7()}`, description: 'test norms', source: 'synthetic', isActive: true })
    .returning();
  const rows = [];
  for (const sex of ['F', 'M', 'X'] as const)
    for (let age = 6; age <= 25; age += 1)
      rows.push({ normVersionId: v!.id, testCode, sex, age, l: 1, m, s: sd / m, n: 200, provisional: false });
  await h.handle.db.insert(s.normTables).values(rows);
}
