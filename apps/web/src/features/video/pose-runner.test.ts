import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPoseRunner, FrameReadError, seek } from './pose-runner';

const { create, close, detect } = vi.hoisted(() => ({
  create: vi.fn(),
  close: vi.fn(),
  detect: vi.fn(),
}));
vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: async () => ({}) },
  PoseLandmarker: { createFromOptions: create },
}));
const model = { modelUrl: '/pose.task', wasmUrl: '/wasm', version: 'test' };
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe('local video decoding', () => {
  it('uses the CPU if the GPU fails to start and closes it after scoring', async () => {
    create.mockRejectedValueOnce(new Error('webgl')).mockResolvedValueOnce({ close, detectForVideo: detect });
    detect.mockReturnValue({ landmarks: [] });
    const video = document.createElement('video');
    Object.defineProperty(video, 'readyState', { value: 4 });
    video.currentTime = 0.025;
    const run = await createPoseRunner(model);
    expect(await run(video, { fps: 20, frames: 1, onProgress: vi.fn() })).toEqual([null]);
    expect(create.mock.calls.map((call) => call[1].baseOptions.delegate)).toEqual(['GPU', 'CPU']);
    expect(close).toHaveBeenCalledOnce();
  });
  it('refuses an undecodable file before trying to score it', async () => {
    create.mockResolvedValue({ close, detectForVideo: detect });
    const run = await createPoseRunner(model);
    await expect(
      run(document.createElement('video'), { fps: 20, frames: 2, onProgress: vi.fn() }),
    ).rejects.toBeInstanceOf(FrameReadError);
    expect(detect).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });
  it('bounds stalled seeks and cancels immediately', async () => {
    vi.useFakeTimers();
    const video = document.createElement('video');
    Object.defineProperty(video, 'readyState', { value: 1 });
    const stalled = seek(video, 3);
    await vi.advanceTimersByTimeAsync(6100);
    await expect(stalled).resolves.toBe(false);
    const ac = new AbortController();
    const pending = seek(video, 2, ac.signal);
    ac.abort();
    await expect(pending).resolves.toBe(false);
  });
});
