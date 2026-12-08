import type { Landmark } from '@khel/core';
import type { VideoSetup } from '@khel/api-client';

/** Finds one pose per frame; null where no athlete is found. */
export type PoseRunner = (
  video: HTMLVideoElement,
  o: {
    fps: number;
    frames: number;
    startFrame?: number;
    onProgress: (done: number) => void;
    signal?: AbortSignal;
  },
) => Promise<(Landmark[] | null)[]>;

/**
 * MediaPipe Pose in the browser (FR-VID-02…04). The model and its WebAssembly runtime come from the URLs
 * in `video.pose_model`, so an administrator can host them locally. The video is stepped frame by frame
 * (seek, then detect), which is slower than playback but never skips a frame.
 */
export async function createPoseRunner(model: VideoSetup['poseModel']): Promise<PoseRunner> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const bundled = import.meta.env.VITE_LOCAL_POSE_SOURCE as VideoSetup['poseModel'] | null;
  const local = bundled?.modelUrl === model.modelUrl && bundled?.wasmUrl === model.wasmUrl;
  const fileset = await FilesetResolver.forVisionTasks(local ? '/mediapipe' : model.wasmUrl);
  const create = (delegate: 'CPU' | 'GPU') =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: local ? '/mediapipe/pose.task' : model.modelUrl, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
  const landmarker = await create('GPU').catch(() => create('CPU'));
  return async (video, o) => {
    const out: (Landmark[] | null)[] = [];
    try {
      for (let i = 0; i < o.frames; i++) {
        if (o.signal?.aborted) break;
        const frame = (o.startFrame ?? 0) + i;
        const decoded = await seek(video, (frame + 0.5) / o.fps, o.signal);
        if (o.signal?.aborted) break;
        if (!decoded) throw new FrameReadError();
        const res = landmarker.detectForVideo(video, Math.round((frame * 1000) / o.fps));
        const pose = res.landmarks[0];
        out.push(pose ? pose.map((p) => ({ x: p.x, y: p.y, visibility: p.visibility })) : null);
        o.onProgress(i + 1);
      }
      return out;
    } finally {
      landmarker.close();
    }
  };
}

/** Moves the video to a time and waits until the frame is ready. */
export class FrameReadError extends Error {}

export function seek(video: HTMLVideoElement, seconds: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted || video.error || video.readyState < 1) return resolve(false);
    if (!video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - seconds) < 1e-4)
      return resolve(true);
    const done = (success: boolean) => {
      clearTimeout(timer);
      video.removeEventListener('seeked', decoded);
      video.removeEventListener('error', failed);
      signal?.removeEventListener('abort', failed);
      resolve(success);
    };
    const decoded = () => done(video.readyState >= 2);
    const failed = () => done(false);
    const timer = setTimeout(failed, 6000);
    video.addEventListener('seeked', decoded);
    video.addEventListener('error', failed);
    signal?.addEventListener('abort', failed, { once: true });
    try {
      video.currentTime = seconds;
    } catch {
      failed();
    }
  });
}
