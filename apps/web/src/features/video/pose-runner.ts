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
  const fileset = await FilesetResolver.forVisionTasks(model.wasmUrl);
  const landmarker = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: model.modelUrl, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numPoses: 1,
  });
  return async (video, o) => {
    const out: (Landmark[] | null)[] = [];
    try {
      for (let i = 0; i < o.frames; i++) {
        if (o.signal?.aborted) break;
        const frame = (o.startFrame ?? 0) + i;
        await seek(video, (frame + 0.5) / o.fps, o.signal);
        if (o.signal?.aborted) break;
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
export function seek(video: HTMLVideoElement, seconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted || Math.abs(video.currentTime - seconds) < 1e-4) return resolve();
    const done = () => {
      video.removeEventListener('seeked', done);
      signal?.removeEventListener('abort', done);
      video.removeEventListener('error', done);
      resolve();
    };
    video.addEventListener('seeked', done);
    signal?.addEventListener('abort', done, { once: true });
    video.addEventListener('error', done, { once: true });
    video.currentTime = seconds;
  });
}
