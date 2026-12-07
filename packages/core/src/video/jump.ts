import {
  VideoAnalysisError,
  assertFrameRate,
  crossingAt,
  fillGaps,
  median,
  robustSigma,
  round,
} from './signal';

/**
 * Vertical jump height from flight time (FR-VID-02): h = g·t²/8, where t is the time between take-off and
 * landing. Needs no camera calibration, only a high frame rate. The input is the height of the feet above
 * the floor per frame, in any unit (image pixels flipped so up is positive work fine).
 */

export const GRAVITY = 9.80665;

export interface JumpOptions {
  fps: number;
  minFps: number;
  /** Frames from the start that show the athlete standing; the floor level is their median. Default 10. */
  baselineFrames?: number;
  /** Shortest flight that counts, in ms (shorter is noise or a heel raise). Default 100. */
  minFlightMs?: number;
}

export interface JumpFlight {
  /** Fractional frame indices. */
  takeoffFrame: number;
  landingFrame: number;
  peakFrame: number;
  flightMs: number;
  heightCm: number;
}

export interface JumpAnalysis {
  /** The highest jump found; the video may hold several attempts. */
  best: JumpFlight;
  flights: JumpFlight[];
  /** 0–1: how cleanly the feet leave and return to the floor compared with the noise. */
  confidence: number;
}

export const heightFromFlight = (flightMs: number): number => ((GRAVITY * (flightMs / 1000) ** 2) / 8) * 100;

export function analyseJump(feet: readonly (number | null)[], o: JumpOptions): JumpAnalysis {
  assertFrameRate('jump', o.fps, o.minFps);
  const nBase = o.baselineFrames ?? 10;
  const filled = fillGaps(feet, 2);
  const firstMissing = filled.findIndex((v) => v === null);
  const y = (firstMissing < 0 ? filled : filled.slice(0, firstMissing)) as number[];
  if (y.length < nBase + 3)
    throw new VideoAnalysisError('too_short', 'The video is too short to find a jump');
  const floor = median(y.slice(0, nBase));
  const noise = robustSigma(y.slice(0, nBase));
  const peak = Math.max(...y);
  const range = peak - floor;
  if (range <= 0) throw new VideoAnalysisError('no_event', 'The feet never leave the floor');
  // Above 4σ of standing noise and 5 % of the jump, so a wobble never counts as flight.
  const level = floor + Math.max(4 * noise, 0.05 * range);

  const flights: JumpFlight[] = [];
  let i = nBase;
  while (i < y.length - 1) {
    if (!(y[i]! <= level && y[i + 1]! > level)) {
      i++;
      continue;
    }
    const up = crossingAt(y, i, level);
    let j = i + 1;
    while (j < y.length - 1 && !(y[j]! > level && y[j + 1]! <= level)) j++;
    if (j >= y.length - 1) break;
    const down = crossingAt(y, j, level);
    // The crossings sit slightly above the floor; step back to the floor along the local velocity.
    const vUp = y[i + 1]! - y[i]!;
    const vDown = y[j + 1]! - y[j]!;
    const takeoff = up - (level - floor) / vUp;
    const landing = down + (level - floor) / -vDown;
    const flightMs = ((landing - takeoff) / o.fps) * 1000;
    let top = i + 1;
    for (let k = i + 1; k <= j; k++) if (y[k]! > y[top]!) top = k;
    if (flightMs >= (o.minFlightMs ?? 100))
      flights.push({
        takeoffFrame: round(takeoff, 3),
        landingFrame: round(landing, 3),
        peakFrame: top,
        flightMs: round(flightMs, 1),
        heightCm: round(heightFromFlight(flightMs), 1),
      });
    i = j + 1;
  }
  if (!flights.length) throw new VideoAnalysisError('no_event', 'No take-off and landing were found');
  const best = flights.reduce((a, b) => (b.flightMs > a.flightMs ? b : a));
  const confidence = round(Math.max(0, Math.min(1, 1 - (4 * noise) / range)), 2);
  return { best, flights, confidence };
}
