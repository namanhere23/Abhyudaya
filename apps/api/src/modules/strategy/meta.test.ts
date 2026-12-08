import { it, expect } from 'vitest';
import { analyseStrategy } from '@khel/core';
import { loadEnv } from '../../env';
import { explain } from './meta';
const report = analyseStrategy(
  { competitionId: 'synthetic', target: 10, programComplete: false, preparationSlots: 1, categories: [] },
  [],
);
const env = loadEnv({
  NODE_ENV: 'test',
  JWT_SECRET: 'synthetic-secret-for-unit-tests-only',
  META_API_KEY: 'synthetic',
});
it('validates claim membership and exact coverage, without sending report rows', async () => {
  const transport: typeof fetch = async (_, options) => {
    const body = JSON.parse(String(options?.body));
    expect(JSON.parse(body.messages[1].content)).toEqual({
      focus: 'target',
      available: ['program_incomplete', 'confirm_entries'],
    });
    return Response.json({
      choices: [
        { message: { content: JSON.stringify({ claims: ['confirm_entries', 'program_incomplete'] }) } },
      ],
    });
  };
  expect((await explain(report, 'target', env, transport)).mode).toBe('meta');
  for (const bad of [
    null,
    ['confirm_entries'],
    ['confirm_entries', 'confirm_entries'],
    ['an invented result'],
    ['confirm_entries', 'program_incomplete', 'a third claim'],
  ]) {
    expect(
      (
        await explain(report, 'target', env, async () =>
          Response.json({ choices: [{ message: { content: JSON.stringify({ claims: bad }) } }] }),
        )
      ).mode,
    ).toBe('template');
  }
  expect((await explain(report, 'target', env, async () => new Response(null, { status: 429 }))).mode).toBe(
    'template',
  );
  expect(
    (
      await explain(report, 'target', env, async () => {
        throw Error('offline');
      })
    ).mode,
  ).toBe('template');
});
