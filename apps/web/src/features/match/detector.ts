import {
  BoxTracker,
  type BallCandidate,
  type Box,
  type CourtCalibration,
  type CourtDefinition,
  type Detection,
  type MatchObservations,
  type MatchSettings,
  type MatchDetection,
} from '@khel/core';
import type { MatchSetup } from '@khel/api-client';
import { ballCandidates, toGray, type GrayFrame } from './ball-candidates';
import { stepFrames } from './frames';
import {
  buildObservations,
  detectorVersion,
  onCourt,
  playerAt,
  poseCrop,
  poseSummary,
  searchRegion,
  torsoColour,
  TrackletBuilder,
} from './pipeline';

export interface DetectInput {
  video: HTMLVideoElement;
  court: CourtDefinition;
  calibration: CourtCalibration;
  settings: MatchSettings;
  detection: MatchDetection;
  poseModel: MatchSetup['poseModel'];
  /** Analysed frames a second and how many of them. */
  fps: number;
  frames: number;
  onProgress: (done: number, total: number) => void;
  signal?: AbortSignal;
}

export interface DetectResult {
  observations: MatchObservations;
  /** A picture of each player (JPEG data URL), for naming them. Kept on this device only. */
  thumbnails: Record<string, string>;
}

/** Finds the players and the ball in a match video. Tests replace it with a scripted one. */
export type MatchDetector = (input: DetectInput) => Promise<DetectResult>;

const THUMB_HEIGHT = 120;

function canvas(width: number, height: number, readBack = false) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  const ctx = c.getContext('2d', readBack ? { willReadFrequently: true } : undefined);
  if (!ctx) throw new Error('Canvas is not available');
  return { c, ctx };
}

/**
 * The real detector (P25), all in the browser: MediaPipe's object detector finds people on the court every
 * `personEvery` analysed frames, MediaPipe Pose reads each person's pose on a crop, a ByteTrack-style
 * tracker follows them, and frame differencing proposes the ball or shuttle on every frame. Models and their
 * runtime load from the configured URLs.
 */
export const detectMatch: MatchDetector = async (input) => {
  const { video, court, calibration, settings, detection, fps, frames, signal } = input;
  const { FilesetResolver, ObjectDetector, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(input.poseModel.wasmUrl);
  const people = await ObjectDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: detection.personModel.modelUrl, delegate: 'GPU' },
    runningMode: 'IMAGE',
    scoreThreshold: detection.personMinScore,
    categoryAllowlist: ['person'],
    maxResults: detection.maxPeoplePerFrame,
  });
  const poses = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: input.poseModel.modelUrl, delegate: 'GPU' },
    runningMode: 'IMAGE',
    numPoses: 1,
  });
  try {
    const width = video.videoWidth;
    const height = video.videoHeight;
    const every = detection.personEvery;
    const frame = canvas(width, height);
    const region = searchRegion(court, calibration, settings.courtMarginM, detection.cropHeadroomM, {
      width,
      height,
    });
    const crop = canvas(region.w, region.h);
    const scale = width / Math.min(width, detection.ball.workWidthPx);
    const work = canvas(width / scale, height / scale, true);
    const pose = canvas(detection.poseCropPx, detection.poseCropPx);
    const tracker = new BoxTracker({ ...settings.tracker, fps: fps / every });
    const tracklets = new TrackletBuilder();
    const candidates: BallCandidate[][] = [];
    const thumbs = new Map<
      number,
      { frame: number; foot: [number, number]; heightPx: number; image: string }
    >();
    let prev: GrayFrame | null = null;
    let done = 0;

    await stepFrames(video, {
      fps,
      frames,
      signal,
      grab: () => frame.ctx.drawImage(video, 0, 0, width, height),
      each: (f) => {
        work.ctx.drawImage(frame.c, 0, 0, work.c.width, work.c.height);
        const rgba = work.ctx.getImageData(0, 0, work.c.width, work.c.height).data;
        const gray = toGray(rgba, work.c.width, work.c.height);
        if (prev && court.projectile !== 'none')
          candidates[f] = ballCandidates(prev, gray, rgba, detection.ball, court.ballColour, scale);
        prev = gray;

        if (f % every === 0) {
          const k = f / every;
          crop.ctx.drawImage(frame.c, region.x, region.y, region.w, region.h, 0, 0, region.w, region.h);
          const found: Detection[] = [];
          for (const d of people.detect(crop.c).detections) {
            const b = d.boundingBox;
            if (!b) continue;
            const box: Box = [
              region.x + b.originX,
              region.y + b.originY,
              region.x + b.originX + b.width,
              region.y + b.originY + b.height,
            ];
            if (
              !onCourt(court, calibration.imageToCourt, settings.courtMarginM, [
                (box[0] + box[2]) / 2,
                box[3],
              ])
            )
              continue;
            found.push({ box, score: d.categories[0]?.score ?? 0 });
          }
          for (const t of tracker.update(found)) {
            const [x1, y1, x2, y2] = t.box;
            const square = poseCrop(t.box);
            pose.ctx.clearRect(0, 0, pose.c.width, pose.c.height);
            pose.ctx.drawImage(
              frame.c,
              square.x,
              square.y,
              square.size,
              square.size,
              0,
              0,
              pose.c.width,
              pose.c.height,
            );
            const foot: [number, number] = [(x1 + x2) / 2, y2];
            tracklets.add(k, t.id, {
              foot,
              heightPx: y2 - y1,
              pose: poseSummary(poses.detect(pose.c).landmarks[0], square),
              colour: torsoColour(rgba, work.c.width, work.c.height, t.box, scale),
            });
            const best = thumbs.get(t.id);
            if (!best || y2 - y1 > best.heightPx * 1.15) {
              const thumb = canvas(((x2 - x1) * THUMB_HEIGHT) / (y2 - y1), THUMB_HEIGHT);
              thumb.ctx.drawImage(frame.c, x1, y1, x2 - x1, y2 - y1, 0, 0, thumb.c.width, thumb.c.height);
              thumbs.set(t.id, {
                frame: k,
                foot,
                heightPx: y2 - y1,
                image: thumb.c.toDataURL('image/jpeg', 0.8),
              });
            }
          }
        }
        done += 1;
        input.onProgress(Math.min(f + 1, frames), frames);
      },
    });
    if (signal?.aborted) throw new DOMException('Detection stopped', 'AbortError');
    if (!done) throw new Error('No frame of this video could be read');

    const { observations, linked } = buildObservations({
      fps,
      frames,
      width,
      height,
      modelVersion: detectorVersion(detection, input.poseModel.version),
      every,
      tracklets: tracklets.tracklets(),
      candidates,
      court,
      calibration,
      settings,
    });
    const thumbnails: Record<string, string> = {};
    const tallest: Record<string, number> = {};
    for (const t of thumbs.values()) {
      const key = playerAt(linked, t.frame, t.foot);
      if (key && t.heightPx > (tallest[key] ?? 0)) {
        tallest[key] = t.heightPx;
        thumbnails[key] = t.image;
      }
    }
    return { observations, thumbnails };
  } finally {
    people.close();
    poses.close();
  }
};
