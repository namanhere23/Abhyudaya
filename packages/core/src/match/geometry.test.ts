import { describe, expect, it } from 'vitest';
import {
  applyHomography,
  calibrateCourt,
  cameraFromHomography,
  fitHomography,
  homographyRms,
  hungarian,
  invert3,
  MatchAnalysisError,
  pointInPolygon,
  project,
  rayAtHeight,
  rayThrough,
  type Mat3,
  type Point,
} from './index';
import { cameraLookingAt } from './synthetic';
import { TEST_BADMINTON_COURT, TEST_MATCH_SETTINGS } from './testing';

const H: Mat3 = [80, 12, 400, -5, -30, 900, 0.001, -0.02, 1];
const court: Point[] = [
  [0, 0],
  [6.1, 0],
  [6.1, 13.4],
  [0, 13.4],
  [0, 4.72],
  [6.1, 4.72],
  [3.05, 8.68],
];

describe('homography (P25-T01)', () => {
  it('recovers a known homography from four and from seven points', () => {
    for (const n of [4, 7]) {
      const src = court.slice(0, n);
      const dst = src.map((p) => applyHomography(H, p)!);
      const fit = fitHomography(src, dst)!;
      expect(homographyRms(fit, src, dst)).toBeLessThan(1e-6);
      const q = applyHomography(fit, [2, 9])!;
      const truth = applyHomography(H, [2, 9])!;
      expect(q[0]).toBeCloseTo(truth[0], 6);
      expect(q[1]).toBeCloseTo(truth[1], 6);
    }
  });

  it('inverts back to court metres and refuses collinear points', () => {
    const inv = invert3(H)!;
    const back = applyHomography(inv, applyHomography(H, [1.5, 3])!)!;
    expect(back[0]).toBeCloseTo(1.5, 9);
    expect(back[1]).toBeCloseTo(3, 9);
    const line: Point[] = [
      [0, 0],
      [1, 1],
      [2, 2],
      [3, 3],
    ];
    expect(
      fitHomography(
        line,
        line.map((p) => [p[0] * 2, p[1] * 2] as Point),
      ),
    ).toBeNull();
  });

  it('tests points against a polygon', () => {
    const square: Point[] = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    expect(pointInPolygon([0.5, 0.5], square)).toBe(true);
    expect(pointInPolygon([1.5, 0.5], square)).toBe(false);
  });

  it('finds the minimum-cost assignment, also for rectangular matrices', () => {
    expect(
      hungarian([
        [4, 1, 3],
        [2, 0, 5],
        [3, 2, 2],
      ]),
    ).toEqual([1, 0, 2]);
    expect(hungarian([[5, 1, 9]])).toEqual([1]);
    expect(hungarian([[3], [1], [2]])).toEqual([-1, 0, -1]);
  });
});

describe('camera from the court (P25-T01)', () => {
  const W = 1920;
  const Hh = 1080;
  const cam = cameraLookingAt([3.05, -4, 5], [3.05, 7, 0], 1500, W, Hh);
  const clicks = (c = cam) =>
    Object.fromEntries(
      TEST_BADMINTON_COURT.calibration.map((id) => {
        const k = TEST_BADMINTON_COURT.keypoints[id]!;
        return [id, project(c, [k[0], k[1], 0])!];
      }),
    );

  it('recovers focal length and camera position from the court homography', () => {
    const cal = calibrateCourt(TEST_BADMINTON_COURT, clicks(), { width: W, height: Hh }, TEST_MATCH_SETTINGS);
    expect(cal.rmsPx).toBeLessThan(1e-6);
    expect(cal.cameraIssue).toBeNull();
    expect(cal.camera!.f).toBeCloseTo(1500, 0);
    expect(cal.camera!.centre[0]).toBeCloseTo(3.05, 2);
    expect(cal.camera!.centre[1]).toBeCloseTo(-4, 2);
    expect(cal.camera!.centre[2]).toBeCloseTo(5, 2);
    // A point in the air projects where the true camera puts it, and its ray finds it again.
    const air: [number, number, number] = [2, 9, 3];
    const p = project(cal.camera!, air)!;
    const q = project(cam, air)!;
    expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeLessThan(0.01);
    const hit = rayAtHeight(rayThrough(cal.camera!, p), 3)!;
    expect(hit[0]).toBeCloseTo(2, 3);
    expect(hit[1]).toBeCloseTo(9, 3);
  });

  it('turns off 3D for mirrored clicks and for a camera with no perspective', () => {
    const m = clicks();
    const swapped = {
      ...m,
      nearLeft: m.nearRight!,
      nearRight: m.nearLeft!,
      farRight: m.farLeft!,
      farLeft: m.farRight!,
      nearServiceLeft: m.nearServiceRight!,
      nearServiceRight: m.nearServiceLeft!,
      farServiceRight: m.farServiceLeft!,
      farServiceLeft: m.farServiceRight!,
    };
    const cal = calibrateCourt(TEST_BADMINTON_COURT, swapped, { width: W, height: Hh }, TEST_MATCH_SETTINGS);
    expect(cal.camera).toBeNull();
    expect(cal.cameraIssue).toBe('mirrored');
    // Straight down: an affine image of the floor carries no perspective to fix the focal length.
    const flat: Mat3 = [50, 0, 300, 0, 50, 100, 0, 0, 1];
    expect(cameraFromHomography(flat, W, Hh, [3, 6.7]).reason).toBe('degenerate');
  });

  it('refuses too few points, unknown points and badly placed clicks', () => {
    const size = { width: W, height: Hh };
    const m = clicks();
    const three = { nearLeft: m.nearLeft!, nearRight: m.nearRight!, farRight: m.farRight! };
    expect(() => calibrateCourt(TEST_BADMINTON_COURT, three, size, TEST_MATCH_SETTINGS)).toThrow(
      MatchAnalysisError,
    );
    expect(() =>
      calibrateCourt(TEST_BADMINTON_COURT, { ...m, centreSpot: [1, 1] }, size, TEST_MATCH_SETTINGS),
    ).toThrow(/Unknown court points/);
    const off = { ...m, farServiceLeft: [m.farServiceLeft![0] + 60, m.farServiceLeft![1] + 40] as Point };
    try {
      calibrateCourt(TEST_BADMINTON_COURT, off, size, TEST_MATCH_SETTINGS);
      expect.unreachable();
    } catch (e) {
      expect((e as MatchAnalysisError).code).toBe('calibration_error');
    }
  });
});
