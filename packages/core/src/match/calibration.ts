import { cameraFromHomography, type Camera } from './camera';
import { fitHomography, homographyRms, invert3, type Mat3, type Point } from './geometry';
import type { CourtDefinition, MatchSettings } from './schemas';

export class MatchAnalysisError extends Error {
  constructor(
    readonly code:
      'unknown_court' | 'calibration_points' | 'calibration_error' | 'too_long' | 'low_fps' | 'no_players',
    message: string,
  ) {
    super(message);
    this.name = 'MatchAnalysisError';
  }
}

export interface CourtCalibration {
  /** Court metres → image pixels. */
  courtToImage: Mat3;
  /** Image pixels → court metres (floor plane). */
  imageToCourt: Mat3;
  /** RMS distance between the clicked points and the fitted court, in pixels. */
  rmsPx: number;
  points: number;
  camera: Camera | null;
  /** Why 3D is unavailable, when it is. */
  cameraIssue: 'mirrored' | 'degenerate' | 'off_centre' | null;
}

/**
 * Fits the court to the coach's clicks (P25). Four keypoints fix the plane; more points also measure how
 * carefully they were placed, and a fit worse than `maxReprojectionPx` is refused rather than producing
 * distances on a wrong court.
 */
export function calibrateCourt(
  court: CourtDefinition,
  clicks: Record<string, readonly [number, number]>,
  size: { width: number; height: number },
  settings: Pick<MatchSettings, 'maxReprojectionPx'>,
): CourtCalibration {
  const ids = Object.keys(clicks).filter((id) => court.keypoints[id]);
  const unknown = Object.keys(clicks).filter((id) => !court.keypoints[id]);
  if (unknown.length)
    throw new MatchAnalysisError('calibration_points', `Unknown court points: ${unknown.join(', ')}`);
  if (ids.length < 4) throw new MatchAnalysisError('calibration_points', 'Mark at least four court points');
  const courtPts: Point[] = ids.map((id) => court.keypoints[id]!);
  const imagePts: Point[] = ids.map((id) => clicks[id]!);
  const courtToImage = fitHomography(courtPts, imagePts);
  const imageToCourt = courtToImage && invert3(courtToImage);
  if (!courtToImage || !imageToCourt)
    throw new MatchAnalysisError(
      'calibration_points',
      'The marked points do not outline a court; three may be on one line',
    );
  const rmsPx = homographyRms(courtToImage, courtPts, imagePts);
  if (rmsPx > settings.maxReprojectionPx)
    throw new MatchAnalysisError(
      'calibration_error',
      `The marked points disagree by ${rmsPx.toFixed(1)} px; check that each point is on the right line`,
    );
  const recovered = cameraFromHomography(
    courtToImage,
    size.width,
    size.height,
    [court.width / 2, court.length / 2],
    {
      court: courtPts,
      image: imagePts,
      maxRmsPx: settings.maxReprojectionPx,
    },
  );
  return {
    courtToImage,
    imageToCourt,
    rmsPx,
    points: ids.length,
    camera: recovered.camera,
    cameraIssue: recovered.reason === 'ok' ? null : recovered.reason,
  };
}

/** Court outline (metres) grown by `margin`, for keeping people and balls on this court only. */
export function courtArea(court: Pick<CourtDefinition, 'width' | 'length'>, margin: number): Point[] {
  return [
    [-margin, -margin],
    [court.width + margin, -margin],
    [court.width + margin, court.length + margin],
    [-margin, court.length + margin],
  ];
}
