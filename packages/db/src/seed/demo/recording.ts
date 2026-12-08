import { and, eq, sql } from 'drizzle-orm';
import {
  consentStatusOf,
  formatHumanId,
  isoDate,
  phoneticKey,
  searchText,
  type ConsentPurpose,
} from '@khel/core';
import { type Db } from '../../client';
import * as s from '../../schema';
import example from '../../../seeds/demo/recording-athlete.json';

/** Only invoked for the local recording database. A returning fixture keeps its current consent. */
export async function prepareRecordingAthlete(db: Db) {
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: s.athletes.id })
      .from(s.athletes)
      .where(eq(s.athletes.id, example.id));
    if (existing) return;
    const [squad] = await tx
      .select({
        id: s.squads.id,
        institutionId: s.squads.institutionId,
        sportId: s.squads.sportId,
      })
      .from(s.squads)
      .innerJoin(s.squadCoaches, eq(s.squadCoaches.squadId, s.squads.id))
      .innerJoin(s.coaches, eq(s.coaches.id, s.squadCoaches.coachId))
      .where(
        and(eq(s.coaches.phone, example.coachPhone), eq(s.coaches.isDemo, true), eq(s.squads.isDemo, true)),
      )
      .limit(1);
    if (!squad) throw new Error('The recording squad is missing from the demo dataset.');
    const [head] = await tx
      .select({ user: s.positions.holderUserId })
      .from(s.positions)
      .where(
        and(
          eq(s.positions.isDemo, true),
          eq(s.positions.role, 'institution_head'),
          eq(s.positions.scopeId, squad.institutionId),
        ),
      );
    if (!head?.user) throw new Error('The recording institution needs a demo head.');
    const now = new Date(),
      day = isoDate(now);
    const [sequence] = await tx
      .select({ n: sql<number>`nextval('athlete_human_id_seq')::int` })
      .from(s.athletes)
      .where(eq(s.athletes.isDemo, true))
      .limit(1);
    const purposes: ConsentPurpose[] = ['development_monitoring', 'video', 'external_sharing'];
    await tx.insert(s.athletes).values({
      id: example.id,
      humanId: formatHumanId('athlete', sequence!.n, Number(day.slice(0, 4))),
      nameEn: example.nameEn,
      nameHi: example.nameHi,
      nameKey: phoneticKey(example.nameEn),
      searchText: searchText(example.nameEn) + ' ' + searchText(example.nameHi),
      dateOfBirth: Number(day.slice(0, 4)) - 16 + '-01-01',
      sex: 'F',
      consentPurposes: purposes,
      consentStatus: consentStatusOf(purposes, true),
      primaryInstitutionId: squad.institutionId,
      primarySportId: squad.sportId,
      trainingStartedOn: day,
      isDemo: true,
    });
    const [guardian] = await tx
      .insert(s.guardians)
      .values({ athleteId: example.id, ...example.guardian })
      .returning({ id: s.guardians.id });
    await tx
      .insert(s.consents)
      .values({
        athleteId: example.id,
        guardianId: guardian!.id,
        noticeVersion: example.notice,
        method: 'paper_guardian_otp',
        givenAt: now,
        purposes,
      });
    await tx
      .insert(s.enrolments)
      .values({
        athleteId: example.id,
        institutionId: squad.institutionId,
        sportId: squad.sportId,
        squadId: squad.id,
        startOn: day,
        status: 'active',
      });
    await tx
      .insert(s.athleteHandovers)
      .values({
        athleteId: example.id,
        authorId: head.user,
        worked: example.worked,
        tried: example.tried,
        checkNext: example.checkNext,
        publishedAt: now,
      });
  });
}
