import { jointAngle } from './reps';
import type { VideoTestSetup } from './measure';

/**
 * Turning pose landmarks into the one-number-per-frame signal each analysis reads. Landmarks follow the
 * 33-point BlazePose layout used by MediaPipe Pose: x and y normalised to the frame (y grows downwards),
 * with a visibility score. Browser and phone both call this, so they send the server the same signal.
 */

export interface Landmark {
  x: number;
  y: number;
  visibility?: number;
}

/** BlazePose indices, left then right. */
export const POSE = {
  shoulder: [11, 12],
  elbow: [13, 14],
  wrist: [15, 16],
  hip: [23, 24],
  knee: [25, 26],
  ankle: [27, 28],
  heel: [29, 30],
  foot: [31, 32],
} as const;

/** Lines drawn between landmarks for the skeleton overlay. */
export const SKELETON: readonly [number, number][] = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 29],
  [29, 31],
  [28, 30],
  [30, 32],
];

const MIN_VISIBILITY = 0.5;
const seen = (p: Landmark | undefined): p is Landmark => !!p && (p.visibility ?? 1) >= MIN_VISIBILITY;

/** The side (0 left, 1 right) whose landmarks are seen best in this frame. */
function bestSide(frame: readonly Landmark[], parts: readonly (keyof typeof POSE)[]): 0 | 1 | null {
  const score = (side: 0 | 1) =>
    parts.reduce((sum, p) => sum + (frame[POSE[p][side]]?.visibility ?? (frame[POSE[p][side]] ? 1 : 0)), 0);
  const l = score(0);
  const r = score(1);
  const side = l >= r ? 0 : 1;
  return parts.every((p) => seen(frame[POSE[p][side]])) ? side : null;
}

const JOINTS = {
  elbow: ['shoulder', 'elbow', 'wrist'],
  hip: ['shoulder', 'hip', 'knee'],
  knee: ['hip', 'knee', 'ankle'],
} as const;

/** One value for one frame, or null when the pose is missing or the needed points are not visible. */
export function frameValue(
  setup: VideoTestSetup,
  frame: readonly Landmark[] | null,
  aspectRatio = 1,
): number | null {
  if (!frame?.length) return null;
  if (setup.kind === 'jump') {
    // Height of the feet: 1 − y, so up is positive; the mean of the visible ankles and heels.
    const pts = [...POSE.ankle, ...POSE.heel].map((i) => frame[i]).filter(seen);
    return pts.length ? 1 - pts.reduce((s, p) => s + p.y, 0) / pts.length : null;
  }
  if (setup.kind === 'sprint') {
    const hips = POSE.hip.map((i) => frame[i]).filter(seen);
    return hips.length ? hips.reduce((s, p) => s + p.x, 0) / hips.length : null;
  }
  const parts = JOINTS[setup.joint ?? 'elbow'];
  const side = bestSide(frame, parts);
  if (side === null) return null;
  const [a, b, c] = parts.map((part) => {
    const point = frame[POSE[part][side]]!;
    return { x: point.x * aspectRatio, y: point.y };
  });
  return jointAngle(a!, b!, c!);
}

export const signalFromPose = (
  setup: VideoTestSetup,
  frames: readonly (readonly Landmark[] | null)[],
  aspectRatio = 1,
) => frames.map((f) => frameValue(setup, f, aspectRatio));
