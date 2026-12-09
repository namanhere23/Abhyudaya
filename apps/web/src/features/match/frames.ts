import { seek } from '../video/pose-runner';

interface FrameMeta {
  mediaTime: number;
}
type FrameVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: FrameMeta) => void) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

/**
 * Plays to the next presented frame and pauses there; null when the video ends or the run stops. `grab` runs
 * inside the frame callback, where the video still shows exactly the frame `meta` describes.
 */
function nextFrame(
  video: FrameVideo,
  signal: AbortSignal | undefined,
  grab: (meta: FrameMeta) => void,
): Promise<FrameMeta | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (meta: FrameMeta | null) => {
      if (settled) return;
      settled = true;
      video.removeEventListener('ended', ended);
      signal?.removeEventListener('abort', ended);
      resolve(meta);
    };
    const id = video.requestVideoFrameCallback!((_now, meta) => {
      grab(meta);
      video.pause();
      finish(meta);
    });
    const ended = () => {
      video.cancelVideoFrameCallback?.(id);
      video.pause();
      finish(null);
    };
    video.addEventListener('ended', ended, { once: true });
    signal?.addEventListener('abort', ended, { once: true });
    void video.play().catch(ended);
  });
}

/**
 * The analysed frame a presented frame belongs to. A quarter-frame tolerance keeps NTSC rates (29.97…)
 * from drifting a frame late, and maps the in-between frames of a faster video onto the frame before.
 */
export const frameAt = (seconds: number, fps: number) => Math.floor(seconds * fps + 0.25);

/**
 * Visits the frames of a video in order, at `fps` analysed frames a second. `grab(frame)` copies the frame
 * while it is on screen (it must not wait), then `each(frame)` may take its time. Playback that pauses on
 * every presented frame decodes the video once from start to end, much faster than seeking frame by frame;
 * browsers without frame callbacks seek instead. Frames the browser does not present are not visited.
 */
export async function stepFrames(
  video: HTMLVideoElement,
  o: {
    fps: number;
    frames: number;
    signal?: AbortSignal;
    grab: (frame: number) => void;
    each: (frame: number) => void | Promise<void>;
  },
) {
  const v = video as FrameVideo;
  video.muted = true;
  if (!v.requestVideoFrameCallback) {
    for (let f = 0; f < o.frames && !o.signal?.aborted; f++) {
      await seek(video, (f + 0.25) / o.fps, o.signal);
      if (o.signal?.aborted) break;
      o.grab(f);
      await o.each(f);
    }
    return;
  }
  await seek(video, 0, o.signal);
  let last = -1;
  let wanted = -1;
  while (!o.signal?.aborted) {
    const meta = await nextFrame(v, o.signal, (m) => {
      const frame = frameAt(m.mediaTime, o.fps);
      wanted = frame > last && frame < o.frames ? frame : -1;
      if (wanted >= 0) o.grab(frame);
    });
    if (!meta || frameAt(meta.mediaTime, o.fps) >= o.frames) break;
    if (wanted < 0) continue;
    await o.each(wanted);
    last = wanted;
  }
}

/** Common frame rates, the NTSC ones exact (30000/1001 and so on). */
const COMMON_RATES = [
  24000 / 1001,
  24,
  25,
  30000 / 1001,
  30,
  48,
  50,
  60000 / 1001,
  60,
  100,
  120000 / 1001,
  120,
  240,
];

/**
 * The video's own frame rate from the gaps between presented frames (browsers do not report it), snapped to
 * a common rate when close; null if the browser cannot tell.
 */
export async function measureFrameRate(video: HTMLVideoElement, samples = 24): Promise<number | null> {
  const v = video as FrameVideo;
  if (!v.requestVideoFrameCallback) return null;
  video.muted = true;
  await seek(video, 0);
  const times: number[] = [];
  for (let i = 0; i < samples; i++) {
    const meta = await nextFrame(v, undefined, () => undefined);
    if (!meta) break;
    times.push(meta.mediaTime);
  }
  await seek(video, 0);
  const gaps = times
    .slice(1)
    .map((t, i) => t - times[i]!)
    .filter((g) => g > 1e-4)
    .sort((a, b) => a - b);
  if (gaps.length < 4) return null;
  const rate = 1 / gaps[Math.floor(gaps.length / 2)]!;
  return COMMON_RATES.find((r) => Math.abs(r - rate) / r < 0.02) ?? Math.round(rate * 100) / 100;
}

/**
 * How many frames a second to analyse: the video's own rate, or an even fraction of it near the configured
 * rate (a 60 fps video is analysed at 30), so analysed frames are real frames.
 */
export function analysisRate(videoFps: number, target: number): number {
  if (videoFps <= target * 1.25) return videoFps;
  return videoFps / Math.round(videoFps / target);
}
