import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import {
  ClaudeSheetExtractor,
  ExtractionError,
  TextSheetExtractor,
  createSheetExtractor,
} from './sheet-extractor';

const csv = (text: string) => ({
  fileName: 'r.csv',
  mimeType: 'text/csv',
  bytes: new TextEncoder().encode(text),
});
const photo = {
  fileName: 'sheet.jpg',
  mimeType: 'image/jpeg',
  bytes: new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]),
};

function message(over: Record<string, unknown>) {
  return {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-opus-5-5',
    content: [],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
    ...over,
  };
}

/** A Claude client whose HTTP calls are answered locally; `calls` keeps each request body. */
function fakeClient(status: number, body: unknown) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const client = new Anthropic({
    apiKey: 'test-key',
    maxRetries: 0,
    fetch: async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    },
  });
  return { client, calls };
}

describe('sheet extractors', () => {
  it('reads CSV deterministically and refuses photos without an AI key', async () => {
    const x = createSheetExtractor({ ANTHROPIC_API_KEY: '', ANTHROPIC_MODEL: 'claude-opus-5-5' });
    expect(x).toBeInstanceOf(TextSheetExtractor);
    const rows = await x.extract(csv('Rank,Name,Time\n1,Asha Verma,12.81'));
    expect(rows[0]).toMatchObject({ name: 'Asha Verma', performance: 12.81, rank: 1 });
    await expect(x.extract(photo)).rejects.toMatchObject({ code: 'unsupported_file' });
    await expect(x.extract(csv('a,b\n1,2'))).rejects.toMatchObject({ code: 'unreadable' });
  });

  it('sends a photo to Claude with a JSON schema and normalises what comes back', async () => {
    const rows = {
      rows: [
        {
          name: 'आशा वर्मा',
          dob: '01/08/2011',
          institution: null,
          event: '100 m',
          performance: '12.81',
          rank: 1,
          medal: 'स्वर्ण',
        },
        {
          name: 'Pooja Yadav',
          dob: null,
          institution: 'GIC',
          event: '100 m',
          performance: '1:02.3',
          rank: 2,
          medal: 'Silver',
        },
        { name: ' ', dob: null, institution: null, event: null, performance: null, rank: null, medal: null },
      ],
    };
    const { client, calls } = fakeClient(
      200,
      message({ content: [{ type: 'text', text: JSON.stringify(rows) }] }),
    );
    const out = await new ClaudeSheetExtractor(client, 'claude-opus-5-5').extract(photo);
    expect(out).toEqual([
      {
        rowNo: 1,
        name: 'आशा वर्मा',
        dob: '2011-08-01',
        institution: null,
        event: '100 m',
        performance: 12.81,
        rank: 1,
        medal: 'gold',
      },
      {
        rowNo: 2,
        name: 'Pooja Yadav',
        dob: null,
        institution: 'GIC',
        event: '100 m',
        performance: 62.3,
        rank: 2,
        medal: 'silver',
      },
    ]);
    const body = calls[0]!.body as {
      model: string;
      output_config: { format: { type: string } };
      fallbacks: string;
      messages: { content: { type: string; source?: { media_type: string } }[] }[];
    };
    expect(calls[0]!.url).toContain('/v1/messages');
    expect(body.model).toBe('claude-opus-5-5');
    expect(body.output_config.format.type).toBe('json_schema');
    expect(body.fallbacks).toBe('default');
    expect(body.messages[0]!.content[0]).toMatchObject({
      type: 'image',
      source: { media_type: 'image/jpeg' },
    });
  });

  it('never calls Claude for a CSV even when a key is set', async () => {
    const { client, calls } = fakeClient(500, {});
    const rows = await new ClaudeSheetExtractor(client, 'm').extract(csv('Name,Time\nAsha,12.8'));
    expect(rows).toHaveLength(1);
    expect(calls).toHaveLength(0);
  });

  it('reports refusals, truncation, API failures and bad output as extraction errors', async () => {
    const cases: [number, unknown, string][] = [
      [200, message({ stop_reason: 'refusal', content: [] }), 'ai_refused'],
      [
        200,
        message({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"rows":[' }] }),
        'too_long',
      ],
      [200, message({ content: [{ type: 'text', text: '{"rows":"no"}' }] }), 'unreadable'],
      [529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 'ai_unavailable'],
      [401, { type: 'error', error: { type: 'authentication_error', message: 'bad key' } }, 'ai_unavailable'],
      [400, { type: 'error', error: { type: 'invalid_request_error', message: 'bad image' } }, 'unreadable'],
    ];
    for (const [status, body, code] of cases) {
      const { client } = fakeClient(status, body);
      const err = await new ClaudeSheetExtractor(client, 'm').extract(photo).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ExtractionError);
      expect((err as ExtractionError).code).toBe(code);
      expect((err as ExtractionError).message).not.toMatch(/at .*\.ts/);
    }
  });
});
