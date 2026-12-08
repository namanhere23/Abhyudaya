import { and, eq, gte, isNull } from 'drizzle-orm';
import { schema as s, type DbOrTx } from '@khel/db';
import { istToday } from '@khel/core';

// Chat grants access to the published calendar only. Proposals and private scenarios stay separate.
export function roadmapCalendar(db: DbOrTx) {
  const m = s.competitions;
  return db
    .select({
      id: m.id,
      name: m.name,
      nameHi: m.nameHi,
      level: m.level,
      stream: m.stream,
      sportId: m.sportId,
      startOn: m.startOn,
      ageCategories: m.ageCategories,
      measured: s.sports.category,
      headToHead: s.sports.headToHead,
    })
    .from(m)
    .innerJoin(s.sports, eq(s.sports.id, m.sportId))
    .where(and(eq(m.status, 'approved'), isNull(m.deletedAt), gte(m.startOn, istToday())))
    .orderBy(m.startOn, m.name, m.id);
}
export type RoadmapMeet = Awaited<ReturnType<typeof roadmapCalendar>>[number];
