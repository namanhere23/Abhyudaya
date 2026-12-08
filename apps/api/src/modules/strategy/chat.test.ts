import { beforeAll, afterAll, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { istToday, type ChatReply, type ChatContext } from '@khel/core';
import { createHarness, type Harness } from '../../test/harness';
let h: Harness, meet: string, team: string;
beforeAll(async () => {
  h = await createHarness({ demoToday: istToday() });
  meet = 'District athletics preparation meet';
  team = (await h.tokenFor('district_officer')).token;
});
afterAll(async () => h?.close());
const send = async (token: string, message: string, context?: ChatContext) => {
  const r = await h.inject('POST', '/api/v1/strategy/chat', { token, body: { message, context } });
  expect(r.statusCode, r.body).toBe(200);
  return r.json<ChatReply>();
};
it('remembers the goal, explains the verified event limit and answers a follow-up', async () => {
  const a = await send(team, 'How can my district win five medals?');
  expect(a.context.target).toBe(5);
  expect(a.choices.some((x) => x.message === meet)).toBe(true);
  const b = await send(team, meet, a.context);
  expect(b.report?.conclusion).toContain('up to 6');
  const updated = await send(team, 'make it 10', b.context);
  expect(updated.report?.conclusion).toContain('4 beyond reach');
  const next = await send(team, 'Who should train with whom?', updated.context);
  expect(next.report?.sections[0]?.title).toBe('Who should train together');
  const result = await h.inject(
    'GET',
    '/api/v1/strategy/chat/pdf?competitionId=' + b.context.competitionId + '&target=5&lang=hi',
    { token: team },
  );
  expect(result.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
});
it('builds an exportable provisional plan for a competition supplied in chat', async () => {
  const first = await send(team, 'How can we win 10 medals at the River Cup?');
  expect(first.context.custom?.name).toBe('River Cup');
  const result = await send(team, '15-02-2090', first.context);
  expect(result.report?.date).toBe('15-02-2090');
  expect(result.report?.conclusion).toContain('provisional plan');
  const pdf = await h.inject('POST', '/api/v1/strategy/chat/unlisted-pdf', {
    token: team,
    body: { custom: result.context.custom, target: 10, lang: 'hi' },
  });
  expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
});
it('makes general guidance available to a role without a team planning grant', async () => {
  const staff = await h.tokenFor('panel_member'),
    result = await send(staff.token, '5 medals at ' + meet);
  expect(result.report?.sections.find((s) => s.title === 'Who should train together')?.items).toEqual([]);
  expect(result.report?.sections.find((s) => s.title === 'Who this plan covers')?.text).toContain(
    'published calendar',
  );
});
it('uses personal scope even for an explicitly district-wide request', async () => {
  const athlete = await h.tokenFor('athlete');
  const a = await send(athlete.token, 'How do I win ' + meet + '?');
  expect(a.report?.title).toBe('My competition roadmap');
  expect(a.report?.target).toBe(1);
  const records = await h.handle.db
    .select({ name: s.athletes.nameEn, user: s.athletes.userId })
    .from(s.athletes);
  const self = records.find((p) => p.user === athlete.userId);
  const emitted = a.report?.sections.find((x) => x.title === 'Who should train together')?.items ?? [];
  for (const row of emitted) expect(row.title.startsWith(self!.name + ' ·')).toBe(true);
  const b = await send(athlete.token, 'How can my district win 10 medals in ' + meet + '?', a.context);
  expect(b.report?.title).toBe('My competition roadmap');
  const pdf = await h.inject(
    'GET',
    '/api/v1/strategy/chat/pdf?competitionId=' + a.context.competitionId + '&target=1',
    { token: athlete.token },
  );
  expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
});
it('gives a coach only assigned-squad names, and skips missing program evidence', async () => {
  const coach = await h.tokenFor('coach'),
    a = await send(coach.token, '5 medals at ' + meet);
  expect(JSON.stringify(a.report)).toContain('assigned squads');
  const mine = await h.handle.db
    .select({ name: s.athletes.nameEn })
    .from(s.athletes)
    .innerJoin(s.enrolments, eq(s.enrolments.athleteId, s.athletes.id))
    .innerJoin(s.squadCoaches, eq(s.squadCoaches.squadId, s.enrolments.squadId))
    .innerJoin(s.coaches, eq(s.coaches.id, s.squadCoaches.coachId))
    .where(eq(s.coaches.userId, coach.userId));
  for (const row of a.report!.sections.find((s) => s.title === 'Who should train together')!.items ?? [])
    expect(mine.some((p) => row.title.startsWith(p.name + ' ·'))).toBe(true);
  const [unlisted] = await h.handle.db
    .insert(s.competitions)
    .values({
      name: 'Autumn Invitational',
      sportId: (await h.handle.db.select().from(s.sports))[0]!.id,
      startOn: istToday(),
      endOn: istToday(),
      level: 'state',
    })
    .returning();
  const unknown = await send(team, '5 medals at ' + unlisted!.name);
  expect(unknown.report?.conclusion).toContain('confirm the full event list');
  expect(
    (await h.inject('POST', '/api/v1/strategy/chat', { body: { message: '5 medals' } })).statusCode,
  ).toBe(401);
  expect(
    (
      await h.inject('GET', '/api/v1/strategy/chat/pdf?target=5&competitionId=' + crypto.randomUUID(), {
        token: team,
      })
    ).statusCode,
  ).toBe(404);
});
