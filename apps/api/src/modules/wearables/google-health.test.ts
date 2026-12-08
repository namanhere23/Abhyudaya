import { describe, expect, it, vi } from 'vitest';
import { googleDays, seal, unseal } from './google-health';

describe('Google Health adapter', () => {
  it('reads all pages in a bounded date window and preserves the metric method', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          dataPoints: [
            { dailyRestingHeartRate: { date: { year: 2026, month: 10, day: 1 }, beatsPerMinute: 55 } },
          ],
          nextPageToken: 'next',
        }),
      )
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(
        Response.json({
          dataPoints: [
            {
              dailyHeartRateVariability: {
                date: { year: 2026, month: 10, day: 2 },
                averageHeartRateVariabilityMilliseconds: 42,
              },
            },
          ],
        }),
      );
    const values = await googleDays(
      'test-token',
      ['restingHr', 'rmssd'],
      '2026-10-01',
      '2026-10-03',
      fetcher,
    );
    expect(values).toEqual([
      { date: '2026-10-01', metric: 'restingHr', value: 55 },
      { date: '2026-10-02', metric: 'rmssd', value: 42 },
    ]);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect((fetcher.mock.calls[1]![0] as URL).searchParams.get('pageToken')).toBe('next');
  });
  it('discards a partial window on a quota failure and rejects out-of-range records', async () => {
    const failed = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ nextPageToken: 'next' }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(googleDays('t', ['restingHr'], '2026-10-01', '2026-10-02', failed)).rejects.toThrow();
    const wrong = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        dataPoints: [
          { dailyRestingHeartRate: { date: { year: 2026, month: 10, day: 2 }, beatsPerMinute: 55 } },
        ],
      }),
    );
    await expect(googleDays('t', ['restingHr'], '2026-10-01', '2026-10-02', wrong)).rejects.toThrow();
  });
  it('binds each encrypted token to its grant', () => {
    const key = 'ad'.repeat(32),
      cipher = seal(key, 'first', 'test-token');
    expect(unseal(key, 'first', cipher)).toBe('test-token');
    expect(() => unseal(key, 'second', cipher)).toThrow();
  });
});
