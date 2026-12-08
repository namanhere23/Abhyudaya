import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { wearableReading, type DailyPoint, type WearableMetric } from '@khel/core';
import type { Env } from '../../env';
import { AppError, ForbiddenError, TooManyRequestsError } from '../../lib/errors';

export const googleScope =
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly';
export function googleConfigured(env: Env) {
  return Boolean(
    env.WEARABLE_GOOGLE_CLIENT_ID &&
    env.WEARABLE_GOOGLE_CLIENT_SECRET &&
    env.WEARABLE_TOKEN_KEY &&
    env.WEARABLE_GOOGLE_REDIRECT_URI,
  );
}
export function seal(key: string, context: string, value: string) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv);
  cipher.setAAD(Buffer.from(context));
  const content = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), content].map((x) => x.toString('base64url')).join('.');
}
export function unseal(key: string, context: string, data: string) {
  const [iv, tag, content] = data.split('.').map((x) => Buffer.from(x, 'base64url'));
  if (!iv || !tag || !content) throw new ForbiddenError();
  const cipher = createDecipheriv('aes-256-gcm', Buffer.from(key, 'hex'), iv);
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(content), cipher.final()]).toString('utf8');
}
async function request(url: URL | string, options: RequestInit, transport = fetch) {
  const response = await transport(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 429)
    throw new TooManyRequestsError(Number(response.headers.get('retry-after')) || 60);
  if (!response.ok)
    throw new AppError(
      502,
      'tracker-provider',
      'Google Health request failed',
      'Check the connection and try again',
    );
  return response.json() as Promise<unknown>;
}
export const googleAccountHash = (key: string, id: string) =>
  createHmac('sha256', Buffer.from(key, 'hex'))
    .update('google-health:' + id)
    .digest('hex');
export async function googleIdentity(token: string) {
  return z.object({ healthUserId: z.string().min(1).max(128) }).parse(
    await request('https://health.googleapis.com/v4/users/me/identity', {
      headers: { authorization: 'Bearer ' + token },
    }),
  ).healthUserId;
}
export async function revokeGoogle(token: string) {
  const response = await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    body: new URLSearchParams({ token }),
    redirect: 'error',
    signal: AbortSignal.timeout(6000),
  });
  return response.ok;
}
export async function googleTokens(env: Env, fields: Record<string, string>) {
  const body = new URLSearchParams({
    ...fields,
    client_id: env.WEARABLE_GOOGLE_CLIENT_ID!,
    client_secret: env.WEARABLE_GOOGLE_CLIENT_SECRET!,
  });
  return z
    .object({ access_token: z.string().min(1), refresh_token: z.string().min(1).optional() })
    .parse(await request('https://oauth2.googleapis.com/token', { method: 'POST', body }));
}
const specs = {
  restingHr: ['daily-resting-heart-rate', 'dailyRestingHeartRate', 'beatsPerMinute'],
  rmssd: [
    'daily-heart-rate-variability',
    'dailyHeartRateVariability',
    'averageHeartRateVariabilityMilliseconds',
  ],
} as const;
const pageSchema = z.object({
  dataPoints: z.array(z.record(z.string(), z.unknown())).default([]),
  nextPageToken: z.string().optional(),
});
const civil = z.object({ year: z.number().int(), month: z.number().int(), day: z.number().int() });
export async function googleDays(
  token: string,
  metrics: WearableMetric[],
  from: string,
  until: string,
  transport = fetch,
) {
  const result: DailyPoint[] = [];
  for (const metric of metrics) {
    if (metric !== 'restingHr' && metric !== 'rmssd') throw new ForbiddenError();
    const [type, field, valueKey] = specs[metric],
      filter = type.replaceAll('-', '_') + '.date';
    const url = new URL(
      'https://health.googleapis.com/v4/users/me/dataTypes/' + type + '/dataPoints:reconcile',
    );
    url.searchParams.set('filter', filter + ' >= "' + from + '" AND ' + filter + ' < "' + until + '"');
    url.searchParams.set('dataSourceFamily', 'users/me/dataSourceFamilies/google-wearables');
    const seen = new Set<string>();
    do {
      const page = pageSchema.parse(
        await request(url, { headers: { authorization: 'Bearer ' + token } }, transport),
      );
      for (const raw of page.dataPoints) {
        const record = z.record(z.string(), z.unknown()).parse(raw[field]);
        const d = civil.parse(record.date),
          date = [d.year, String(d.month).padStart(2, '0'), String(d.day).padStart(2, '0')].join('-');
        if (record[valueKey] == null) continue;
        const p = wearableReading.parse({ metric, date, revision: 1, value: Number(record[valueKey]) });
        if (date < from || date >= until || result.some((x) => x.metric === metric && x.date === date))
          throw new AppError(502, 'tracker-response', 'Inconsistent daily record');
        result.push({ metric, date, value: p.value });
      }
      if (!page.nextPageToken) break;
      if (seen.has(page.nextPageToken) || seen.size >= 50)
        throw new AppError(502, 'tracker-response', 'Invalid pagination');
      seen.add(page.nextPageToken);
      url.searchParams.set('pageToken', page.nextPageToken);
    } while (url.searchParams.has('pageToken'));
  }
  return result;
}
