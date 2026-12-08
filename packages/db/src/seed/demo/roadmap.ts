import { and, eq, sql, isNull } from 'drizzle-orm';
import type { DbOrTx } from '../../client';
import * as s from '../../schema';
import scenario from '../../../seeds/demo/strategy.json';

// Can be run independently on an existing demo without resetting athletes or private scenarios.
export async function seedRoadmapProgram(db: DbOrTx) {
  const meets = await db
    .select()
    .from(s.competitions)
    .where(
      and(
        eq(s.competitions.isDemo, true),
        eq(s.competitions.name, scenario.name),
        isNull(s.competitions.deletedAt),
      ),
    );
  for (const meet of meets) {
    const [event] = await db
      .select()
      .from(s.sportEvents)
      .where(and(eq(s.sportEvents.sportId, meet.sportId), eq(s.sportEvents.code, scenario.eventCode)));
    if (!event) continue;
    const program = {
      programComplete: true,
      categories: (['F', 'M'] as const).map((sex) => ({
        eventId: event.id,
        sex,
        ageCategory: scenario.ageCategory,
        entryLimit: scenario.entryLimit,
        awards: scenario.awards,
        source: scenario.source,
        reference: scenario.reference,
        bornFrom: String(Number(meet.startOn.slice(0, 4)) - 17) + '-01-01',
        bornThrough: meet.startOn,
      })),
    };
    await db
      .update(s.configSettings)
      .set({
        value: sql`${JSON.stringify({ [meet.id]: program })}::jsonb || ${s.configSettings.value}`,
      })
      .where(eq(s.configSettings.key, 'strategy.meet_programs'));
  }
}
