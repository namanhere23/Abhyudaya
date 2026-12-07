import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError, type VideoRecord, type VideoSetup } from '@khel/api-client';
import {
  checkCapture,
  flushCaptures,
  loadVideoSetup,
  minFpsFor,
  saveCapture,
  type PendingCapture,
} from './capture';

const setup: VideoSetup = {
  analysis: { CMJ_VIDEO: { kind: 'jump' }, PUSH_UPS: { kind: 'reps', joint: 'elbow', low: 90, high: 150 } },
  minFps: { jump: 120, reps: 30, sprint: 60 },
  poseModel: { modelUrl: 'm', wasmUrl: 'w', version: 'v' },
  retention: { deviceDays: 30, serverDays: 365 },
  maxUploadMb: 25,
};

const memory = () => {
  const m = new Map<string, string>();
  return {
    getMeta: async (k: string) => m.get(k) ?? null,
    setMeta: async (k: string, v: string | null) => (v === null ? m.delete(k) : m.set(k, v)),
  };
};
const record = (athleteId: string) => ({ id: `v-${athleteId}`, athleteId }) as VideoRecord;
const item = (athleteId: string): PendingCapture => ({
  athleteId,
  input: { testCode: 'PUSH_UPS', frameRate: 30 },
  uri: `file:///${athleteId}.mp4`,
  recordedAt: '2026-12-07T05:00:00.000Z',
});
const offline = () => Promise.reject(new NetworkError(new Error('offline')));

describe('phone video capture (P18-T08)', () => {
  it('checks the frame rate the same way the server does', () => {
    expect(checkCapture(setup, 'PUSH_UPS', 30)).toBeNull();
    expect(checkCapture(setup, 'CMJ_VIDEO', 30)).toBe('low_fps');
    expect(checkCapture(setup, 'HEIGHT', 240)).toBe('not_video_test');
    expect(minFpsFor(setup, 'CMJ_VIDEO')).toBe(120);
  });

  it('caches the setup and reads it offline', async () => {
    const store = memory();
    expect((await loadVideoSetup(async () => setup, store)).offline).toBe(false);
    const again = await loadVideoSetup(offline, store);
    expect(again).toEqual({ setup, offline: true });
  });

  it('queues captures without a network and sends them later, dropping ones the server refuses', async () => {
    const store = memory();
    expect(await saveCapture(offline, store, item('a1'))).toEqual({ status: 'queued' });
    expect(await saveCapture(offline, store, item('a2'))).toEqual({ status: 'queued' });
    const now = await saveCapture(async (id) => record(id), store, item('a3'));
    expect(now).toMatchObject({ status: 'sent', video: { id: 'v-a3' } });

    const stillOffline = await flushCaptures(offline, store);
    expect(stillOffline.waiting).toBe(2);

    const result = await flushCaptures(async (id) => {
      if (id === 'a2')
        throw new ApiError(422, {
          type: 'x',
          title: 'Not accepted',
          status: 422,
          code: 'consent_required',
          errorId: 'e',
        });
      return record(id);
    }, store);
    expect(result.sent.map((v) => v.id)).toEqual(['v-a1']);
    expect(result.refused).toMatchObject([{ item: { athleteId: 'a2' }, code: 'consent_required' }]);
    expect(result.waiting).toBe(0);
    expect((await flushCaptures(async (id) => record(id), store)).sent).toHaveLength(0);
  });
});
