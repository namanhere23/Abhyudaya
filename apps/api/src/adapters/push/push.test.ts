import { describe, expect, it, vi } from 'vitest';
import { ExpoPushAdapter } from './index';

describe('Expo push adapter', () => {
  it('sends one message per token and marks unregistered devices', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: [
              { status: 'ok', id: 't1' },
              { status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    );
    const out = await new ExpoPushAdapter(fetchImpl as unknown as typeof fetch).send({
      tokens: ['ExponentPushToken[a]', 'ExponentPushToken[b]'],
      title: 'New case',
      body: 'Asha: absent 3 sessions in a row',
      data: { caseId: 'c1' },
    });
    expect(out).toEqual([
      { token: 'ExponentPushToken[a]', ok: true },
      { token: 'ExponentPushToken[b]', ok: false, error: 'not registered', unregister: true },
    ]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://exp.host/--/api/v2/push/send');
    expect(JSON.parse(String(init.body))).toHaveLength(2);
  });

  it('reports every token failed when the service is down', async () => {
    const fetchImpl = async () => new Response('busy', { status: 503 });
    const out = await new ExpoPushAdapter(fetchImpl as unknown as typeof fetch).send({
      tokens: ['ExponentPushToken[a]'],
      title: 't',
      body: 'b',
    });
    expect(out).toEqual([{ token: 'ExponentPushToken[a]', ok: false, error: 'expo push 503' }]);
  });
});
