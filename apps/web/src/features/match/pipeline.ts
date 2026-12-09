import {
  applyHomography,
  cleanBallTrack,
  courtArea,
  linkTracklets,
  pickBallTrack,
  pointInPolygon,
  spreadTracks,
  type BallCandidate,
  type CourtCalibration,
  type CourtDefinition,
  type MatchDetection,
  type MatchObservations,
  type MatchPlayerTrack,
  type MatchSettings,
  type Point,
  type Rgb,
  type Tracklet,
  type TrackletSample,
} from '@khel/core';

/**
 * The parts of in-browser match detection that need no camera or model (P25): where to look for people,
 * how a pose and a shirt colour are summarised, how tracked boxes become tracklets, and how everything is
 * turned into the observations the server analyses. The video itself never leaves the device.
 */

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The part of the frame searched for people: the court with its margin, plus headroom above every corner
 * for a standing player (measured with the court's own scale at that corner). A small or broken region
 * falls back to the whole frame.
 */
export function searchRegion(
  court: Pick<CourtDefinition, 'width' | 'length'>,
  calibration: Pick<CourtCalibration, 'courtToImage'>,
  marginM: number,
  headroomM: number,
  size: { width: number; height: number },
): Region {
  const whole = { x: 0, y: 0, w: size.width, h: size.height };
  const pts: Point[] = [];
  for (const [cx, cy] of courtArea(court, marginM)) {
    const p = applyHomography(calibration.courtToImage, [cx, cy]);
    const across = applyHomography(calibration.courtToImage, [cx + 1, cy]);
    if (!p || !across) return whole;
    const perM = Math.hypot(across[0] - p[0], across[1] - p[1]);
    pts.push(p, [p[0], p[1] - headroomM * perM]);
  }
  const x1 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0]))));
  const y1 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))));
  const x2 = Math.min(size.width, Math.ceil(Math.max(...pts.map((p) => p[0]))));
  const y2 = Math.min(size.height, Math.ceil(Math.max(...pts.map((p) => p[1]))));
  if (!(x2 - x1 >= 32 && y2 - y1 >= 32)) return whole;
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Whether a person's feet are on this court (with its margin): people on other courts are not tracked. */
export function onCourt(
  court: Pick<CourtDefinition, 'width' | 'length'>,
  imageToCourt: CourtCalibration['imageToCourt'],
  marginM: number,
  foot: Point,
): boolean {
  const at = applyHomography(imageToCourt, foot);
  return !!at && pointInPolygon(at, courtArea(court, marginM));
}

/** A square crop around a person, with room for an outstretched racket arm. */
export function poseCrop(box: readonly [number, number, number, number]): {
  x: number;
  y: number;
  size: number;
} {
  const [x1, y1, x2, y2] = box;
  const size = Math.max(x2 - x1, y2 - y1) * 1.3;
  return { x: (x1 + x2) / 2 - size / 2, y: (y1 + y2) / 2 - size / 2, size };
}

/** MediaPipe Pose landmarks for the summary: nose, left and right shoulder, left and right wrist. */
const SUMMARY_LANDMARKS = [0, 11, 12, 15, 16] as const;

/** The pose summary in frame pixels from landmarks found on a crop (normalised to the crop). */
export function poseSummary(
  landmarks: readonly { x: number; y: number }[] | undefined,
  crop: { x: number; y: number; size: number },
): number[] | null {
  if (!landmarks || landmarks.length <= SUMMARY_LANDMARKS[SUMMARY_LANDMARKS.length - 1]!) return null;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  return SUMMARY_LANDMARKS.flatMap((i) => [
    round1(crop.x + landmarks[i]!.x * crop.size),
    round1(crop.y + landmarks[i]!.y * crop.size),
  ]);
}

/**
 * Mean shirt colour: the upper middle of the body box, read from a smaller copy of the frame (`scale` frame
 * pixels per copy pixel). Only used to keep identities apart, never stored with a name.
 */
export function torsoColour(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  box: readonly [number, number, number, number],
  scale: number,
): Rgb | null {
  const [x1, y1, x2, y2] = box;
  const w = x2 - x1;
  const h = y2 - y1;
  const left = Math.max(0, Math.floor((x1 + 0.3 * w) / scale));
  const right = Math.min(width - 1, Math.ceil((x2 - 0.3 * w) / scale));
  const top = Math.max(0, Math.floor((y1 + 0.2 * h) / scale));
  const bottom = Math.min(height - 1, Math.ceil((y1 + 0.45 * h) / scale));
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      const p = (y * width + x) * 4;
      r += rgba[p]!;
      g += rgba[p + 1]!;
      b += rgba[p + 2]!;
      n += 1;
    }
  return n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : null;
}

/** Collects tracked boxes, detection frame by detection frame, into tracklets. */
export class TrackletBuilder {
  private readonly open = new Map<number, { start: number; samples: (TrackletSample | null)[] }>();

  add(frame: number, id: number, sample: TrackletSample) {
    let t = this.open.get(id);
    if (!t) {
      t = { start: frame, samples: [] };
      this.open.set(id, t);
    }
    while (t.start + t.samples.length < frame) t.samples.push(null);
    t.samples.push(sample);
  }

  tracklets(): Tracklet[] {
    return [...this.open].map(([id, t]) => ({ id, start: t.start, samples: t.samples }));
  }
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Turns what the browser saw into observations: tracklets (found on every `every`-th analysed frame) are
 * linked into players and spread back onto the analysed frames, and the ball track is picked from the
 * candidates and cleaned. Pixel values are rounded to a tenth to keep the upload small.
 */
export function buildObservations(o: {
  fps: number;
  frames: number;
  width: number;
  height: number;
  modelVersion: string;
  every: number;
  tracklets: readonly Tracklet[];
  candidates: readonly (readonly BallCandidate[])[];
  court: CourtDefinition;
  calibration: Pick<CourtCalibration, 'imageToCourt'>;
  settings: MatchSettings;
}): { observations: MatchObservations; linked: MatchPlayerTrack[] } {
  const linked = linkTracklets(o.tracklets, {
    fps: o.fps / o.every,
    maxPlayers: o.court.playersPerSide * 2,
    netY: o.court.length / 2,
    court: o.court,
    imageToCourt: o.calibration.imageToCourt,
    players: o.settings.players,
  });
  const players = spreadTracks(linked, o.every, o.frames).map((p) => ({
    ...p,
    samples: p.samples.map(
      (s) => s && ([round1(s[0]), round1(s[1]), round1(s[2])] as [number, number, number]),
    ),
  }));
  const ballOptions = { ...o.settings.ball, fps: o.fps, diagonal: Math.hypot(o.width, o.height) };
  const candidates = Array.from({ length: o.frames }, (_, i) => o.candidates[i] ?? []);
  const ball =
    o.court.projectile === 'none'
      ? []
      : cleanBallTrack(pickBallTrack(candidates, ballOptions), ballOptions).map(
          (p) => p && ([round1(p[0]), round1(p[1])] as [number, number]),
        );
  return {
    observations: {
      fps: o.fps,
      frameCount: o.frames,
      width: o.width,
      height: o.height,
      modelVersion: o.modelVersion,
      players,
      ball,
    },
    linked,
  };
}

/**
 * Which linked player (keys in detection-frame units, before spreading) a tracklet's sample at `frame`
 * became: the linking copies samples unchanged, so the foot point identifies it.
 */
export function playerAt(linked: readonly MatchPlayerTrack[], frame: number, foot: Point): string | null {
  for (const p of linked) {
    const s = p.samples[frame - p.start];
    if (s && s[0] === foot[0] && s[1] === foot[1]) return p.key;
  }
  return null;
}

/** Court markings in image pixels, for drawing the fitted court over the first frame. */
export function courtLines(
  court: Pick<CourtDefinition, 'lines'>,
  courtToImage: CourtCalibration['courtToImage'],
): [Point, Point][] {
  return court.lines.flatMap(([x1, y1, x2, y2]) => {
    const a = applyHomography(courtToImage, [x1, y1]);
    const b = applyHomography(courtToImage, [x2, y2]);
    return a && b ? [[a, b] as [Point, Point]] : [];
  });
}

/** The detection settings as one version string stored with the analysis. */
export const detectorVersion = (detection: MatchDetection, poseVersion: string) =>
  `${detection.personModel.version}+${poseVersion}`;
