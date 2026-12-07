import {
  ApiError,
  NetworkError,
  type VideoCaptureInput,
  type VideoRecord,
  type VideoSetup,
} from '@khel/api-client';

/**
 * Phone video capture (FR-VID-01, P18-T08). The phone records the test and registers the capture with the
 * server, which checks consent and the frame rate; measurement runs on the web review tool with the same
 * core functions. Captures made without a network wait in a queue and are sent on the next open.
 */

interface MetaStore {
  getMeta: (key: string) => Promise<string | null>;
  setMeta: (key: string, value: string | null) => Promise<unknown>;
}

export const VIDEO_SETUP_KEY = 'video_setup';
export const PENDING_CAPTURES_KEY = 'video_pending_captures';

export interface PendingCapture {
  athleteId: string;
  input: VideoCaptureInput;
  /** Where the recording lives on this phone. */
  uri: string | null;
  recordedAt: string;
}

/** The per-test setup, cached for use without a network. */
export async function loadVideoSetup(fetch: () => Promise<VideoSetup>, store: MetaStore) {
  try {
    const setup = await fetch();
    await store.setMeta(VIDEO_SETUP_KEY, JSON.stringify(setup));
    return { setup, offline: false };
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    const raw = await store.getMeta(VIDEO_SETUP_KEY);
    return { setup: raw ? (JSON.parse(raw) as VideoSetup) : null, offline: true };
  }
}

/** The same check the server makes, so the tester hears about a low frame rate before recording. */
export function checkCapture(
  setup: VideoSetup,
  testCode: string,
  fps: number,
): 'not_video_test' | 'low_fps' | null {
  const test = setup.analysis[testCode];
  if (!test) return 'not_video_test';
  const min = setup.minFps[test.kind] ?? 0;
  return !Number.isFinite(fps) || fps < min ? 'low_fps' : null;
}

export const minFpsFor = (setup: VideoSetup, testCode: string) => {
  const kind = setup.analysis[testCode]?.kind;
  return kind ? (setup.minFps[kind] ?? 0) : 0;
};

async function pending(store: MetaStore): Promise<PendingCapture[]> {
  const raw = await store.getMeta(PENDING_CAPTURES_KEY);
  return raw ? (JSON.parse(raw) as PendingCapture[]) : [];
}

type Send = (athleteId: string, input: VideoCaptureInput) => Promise<VideoRecord>;

/** Registers a capture now, or queues it when there is no network. Server refusals reach the caller. */
export async function saveCapture(
  send: Send,
  store: MetaStore,
  item: PendingCapture,
): Promise<{ status: 'sent'; video: VideoRecord } | { status: 'queued' }> {
  try {
    return { status: 'sent', video: await send(item.athleteId, item.input) };
  } catch (e) {
    if (!(e instanceof NetworkError)) throw e;
    await store.setMeta(PENDING_CAPTURES_KEY, JSON.stringify([...(await pending(store)), item]));
    return { status: 'queued' };
  }
}

/**
 * Sends queued captures. Ones still without a network stay queued; ones the server refuses (consent
 * withdrawn meanwhile, frame rate too low) are dropped and returned so the tester can be told.
 */
export async function flushCaptures(send: Send, store: MetaStore) {
  const queue = await pending(store);
  const keep: PendingCapture[] = [];
  const sent: VideoRecord[] = [];
  const refused: { item: PendingCapture; code: string }[] = [];
  for (const item of queue) {
    try {
      sent.push(await send(item.athleteId, item.input));
    } catch (e) {
      if (e instanceof NetworkError) keep.push(item);
      else if (e instanceof ApiError) refused.push({ item, code: e.problem?.code ?? String(e.status) });
      else throw e;
    }
  }
  await store.setMeta(PENDING_CAPTURES_KEY, keep.length ? JSON.stringify(keep) : null);
  return { sent, refused, waiting: keep.length };
}
