import { describe, expect, it, vi } from 'vitest';
import type { HandoverSource } from '@khel/core/handovers';
import { answerHandover, createHandoverReader } from './answer';
import { loadEnv } from '../../env';
const source: HandoverSource = {
  id: 'private-source',
  kind: 'checkNext',
  text: 'Ask Ravi to check the finish on Friday.',
  date: '2026-12-09',
};
describe('handover answers', () => {
  it('validates model source numbers, hides identifiers and returns original evidence', async () => {
    const reader = vi.fn().mockResolvedValue({ sources: [1], followUp: 'checkNext' });
    const answer = await answerHandover('What should Ravi check?', [source], reader, ['Ravi']);
    expect(reader).toHaveBeenCalledWith('What should [person] check?', [
      { ref: 1, kind: 'checkNext', date: '2026-12-09', text: 'Ask [person] to check the finish on Friday.' },
    ]);
    expect(answer).toEqual({ mode: 'model', matches: [source], open: false, followUp: 'checkNext' });
  });
  it('handles Hindi, unknown records, a failed provider and invented source numbers', async () => {
    for (const reader of [
      vi.fn().mockRejectedValue(Error('offline')),
      vi.fn().mockResolvedValue({ sources: [2], followUp: null }),
    ]) {
      expect(await answerHandover('आगे क्या जाँचें?', [source], reader)).toMatchObject({
        mode: 'local',
        matches: [source],
      });
    }
    expect(await answerHandover('Tennis shoes?', [source])).toMatchObject({
      mode: 'local',
      matches: [],
      open: true,
    });
  });
  it('passes the configured model and provider output through the same grounding check', async () => {
    const transport = vi.fn().mockResolvedValue(
      Response.json({
        choices: [{ message: { content: JSON.stringify({ sources: [1], followUp: null }) } }],
      }),
    );
    const env = loadEnv({
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-for-handover-012345678901',
      META_API_KEY: 'synthetic-test-key',
    });
    expect((await answerHandover('Which detail?', [source], createHandoverReader(env, transport))).mode).toBe(
      'model',
    );
    expect(JSON.parse(transport.mock.calls[0]![1].body)).toMatchObject({ model: env.META_COACHING_MODEL });
  });
});
