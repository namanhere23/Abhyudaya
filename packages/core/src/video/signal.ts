/** Shared helpers for per-frame signals from pose estimation (PRD FR-VID-02…04). */

export type VideoKind = 'jump' | 'reps' | 'sprint';

export class VideoAnalysisError extends Error {
  constructor(
    readonly code: 'low_fps' | 'too_short' | 'no_event' | 'no_rep_cycle' | 'bad_signal',
    message: string,
  ) {
    super(message);
    this.name = 'VideoAnalysisError';
  }
}

/** Measurement needs enough frames per second; below the configured minimum the video is refused. */
export function assertFrameRate(kind: VideoKind, fps: number, minFps: number): void {
  if (!Number.isFinite(fps) || fps < minFps)
    throw new VideoAnalysisError(
      'low_fps',
      `${kind} measurement needs at least ${minFps} fps; this video has ${fps}`,
    );
}

/**
 * Fills short gaps (frames where the pose was not found) by straight-line interpolation; longer gaps stay
 * empty. Leading and trailing gaps are never invented.
 */
export function fillGaps(values: readonly (number | null)[], maxGap: number): (number | null)[] {
  const out = [...values];
  let last = -1;
  for (let i = 0; i < out.length; i++) {
    if (out[i] === null || out[i] === undefined) continue;
    const gap = i - last - 1;
    if (last >= 0 && gap > 0 && gap <= maxGap) {
      const a = out[last]!;
      const b = out[i]!;
      for (let k = 1; k <= gap; k++) out[last + k] = a + ((b - a) * k) / (gap + 1);
    }
    last = i;
  }
  return out;
}

export const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Median absolute deviation scaled to a standard deviation, a noise estimate robust to outliers. */
export const robustSigma = (xs: readonly number[]): number => {
  const m = median(xs);
  return 1.4826 * median(xs.map((x) => Math.abs(x - m)));
};

/** Fractional index where the segment from i to i+1 reaches `level` (linear interpolation). */
export const crossingAt = (values: readonly number[], i: number, level: number): number => {
  const a = values[i]!;
  const b = values[i + 1]!;
  return a === b ? i : i + (level - a) / (b - a);
};

export const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
