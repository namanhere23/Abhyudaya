import { applyHomography, mul3, type Mat3, type Point } from './geometry';

/**
 * A pinhole camera recovered from the court homography (P25). Court coordinates are metres with x across
 * the court (left to right as seen from the camera end), y along it (near baseline 0) and z up, which is a
 * right-handed frame. Assuming square pixels, no skew and the principal point at the image centre, one
 * homography of the court plane fixes the focal length, the rotation and the camera position; that is what
 * lets a single fixed camera place a ball in 3D.
 */

export type Vec3 = readonly [number, number, number];

export interface Camera {
  f: number;
  cx: number;
  cy: number;
  /** World-to-camera rotation, row-major. */
  r: Mat3;
  t: Vec3;
  /** Camera position in court metres. */
  centre: Vec3;
}

export type CameraRecovery =
  { camera: Camera; reason: 'ok' } | { camera: null; reason: 'mirrored' | 'degenerate' | 'off_centre' };

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const norm3 = (a: Vec3) => Math.sqrt(dot(a, a));
const unit = (a: Vec3): Vec3 => scale(a, 1 / (norm3(a) || 1));

/**
 * Camera from a court-to-image homography. `inFront` is a court point that must be in front of the camera
 * (the court centre). A mirrored point order (left and right swapped) puts the camera under the floor and is
 * reported as `mirrored`; a view with no perspective cannot fix the focal length (`degenerate`).
 */
export function cameraFromHomography(
  h: Mat3,
  width: number,
  height: number,
  inFront: Point,
  calibration?: { court: readonly Point[]; image: readonly Point[]; maxRmsPx: number },
): CameraRecovery {
  const cx = width / 2;
  const cy = height / 2;
  const [a, b, c, d, e, f6, g, k, i] = mul3([1, 0, -cx, 0, 1, -cy, 0, 0, 1], h);
  // Two linear equations in w = 1/f² (r1 ⟂ r2 and |r1| = |r2|), solved together by least squares so the
  // better-conditioned one dominates (a camera square-on to the court makes one of them vanish).
  const a1 = a * b + d * e;
  const b1 = g * k;
  const a2 = a * a + d * d - b * b - e * e;
  const b2 = g * g - k * k;
  const denom = a1 * a1 + a2 * a2;
  if (denom < 1e-24) return { camera: null, reason: 'degenerate' };
  const w = -(a1 * b1 + a2 * b2) / denom;
  if (!(w > 0)) return { camera: null, reason: 'degenerate' };
  const f = 1 / Math.sqrt(w);
  const size = Math.max(width, height);
  if (!(f > 0.2 * size && f < 20 * size)) return { camera: null, reason: 'degenerate' };

  const col1: Vec3 = [a / f, d / f, g];
  const col2: Vec3 = [b / f, e / f, k];
  const col3: Vec3 = [c / f, f6 / f, i];
  let lambda = 2 / (norm3(col1) + norm3(col2));
  // The homography's sign is arbitrary: choose the one that puts the court in front of the camera.
  const depth = (col1[2] * inFront[0] + col2[2] * inFront[1] + col3[2]) * lambda;
  if (depth < 0) lambda = -lambda;
  const r1 = unit(scale(col1, lambda));
  const r2 = unit(sub(scale(col2, lambda), scale(r1, dot(scale(col2, lambda), r1))));
  const r3 = cross(r1, r2);
  const t = scale(col3, lambda);
  const r: Mat3 = [r1[0], r2[0], r3[0], r1[1], r2[1], r3[1], r1[2], r2[2], r3[2]];
  const centre: Vec3 = [-dot(r1, t), -dot(r2, t), -dot(r3, t)];
  if (centre[2] <= 0) return { camera: null, reason: 'mirrored' };
  const camera: Camera = { f, cx, cy, r, t, centre };
  if (calibration) {
    const rms = cameraRms(camera, calibration.court, calibration.image);
    if (!(rms <= calibration.maxRmsPx)) return { camera: null, reason: 'off_centre' };
  }
  return { camera, reason: 'ok' };
}

/** Pixel position of a court point (metres); null behind the camera. */
export function project(cam: Camera, p: Vec3): Point | null {
  const { r, t } = cam;
  const x = r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + t[0];
  const y = r[3] * p[0] + r[4] * p[1] + r[5] * p[2] + t[1];
  const z = r[6] * p[0] + r[7] * p[1] + r[8] * p[2] + t[2];
  if (z <= 1e-6) return null;
  return [(cam.f * x) / z + cam.cx, (cam.f * y) / z + cam.cy];
}

export interface Ray {
  origin: Vec3;
  dir: Vec3;
}

/** The line of sight through a pixel, from the camera into the court. */
export function rayThrough(cam: Camera, p: Point): Ray {
  const dc: Vec3 = [(p[0] - cam.cx) / cam.f, (p[1] - cam.cy) / cam.f, 1];
  const { r } = cam;
  const dw: Vec3 = [
    r[0] * dc[0] + r[3] * dc[1] + r[6] * dc[2],
    r[1] * dc[0] + r[4] * dc[1] + r[7] * dc[2],
    r[2] * dc[0] + r[5] * dc[1] + r[8] * dc[2],
  ];
  return { origin: cam.centre, dir: unit(dw) };
}

/** Where a ray meets the horizontal plane at height z; null if it never does in front of the camera. */
export function rayAtHeight(ray: Ray, z: number): Vec3 | null {
  if (Math.abs(ray.dir[2]) < 1e-9) return null;
  const s = (z - ray.origin[2]) / ray.dir[2];
  return s > 0 ? add(ray.origin, scale(ray.dir, s)) : null;
}

/** The point of a ray closest (horizontally) to the vertical line standing at court point (x, y). */
export function rayNearVertical(ray: Ray, at: Point): Vec3 {
  const { origin: o, dir: d } = ray;
  const h = d[0] * d[0] + d[1] * d[1];
  const s = h < 1e-12 ? 0 : ((at[0] - o[0]) * d[0] + (at[1] - o[1]) * d[1]) / h;
  return add(o, scale(d, Math.max(0, s)));
}

/** RMS pixel error of court points projected through the camera (its fit to the clicked points). */
export function cameraRms(cam: Camera, court: readonly Point[], image: readonly Point[]): number {
  let sum = 0;
  court.forEach((p, i) => {
    const q = project(cam, [p[0], p[1], 0]);
    const target = image[i]!;
    sum += q ? (q[0] - target[0]) ** 2 + (q[1] - target[1]) ** 2 : 1e12;
  });
  return Math.sqrt(sum / Math.max(1, court.length));
}

/** Court point under a pixel on the floor plane, through the homography's inverse. */
export const toCourt = (imageToCourt: Mat3, p: Point): Point | null => applyHomography(imageToCourt, p);
