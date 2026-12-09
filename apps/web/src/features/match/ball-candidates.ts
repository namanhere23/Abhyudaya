import type { BallCandidate, CourtDefinition, MatchDetection } from '@khel/core';

/** One frame in gray, at the reduced working size. */
export interface GrayFrame {
  width: number;
  height: number;
  data: Uint8Array;
}

export function toGray(rgba: Uint8ClampedArray, width: number, height: number): GrayFrame {
  const data = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < data.length; i++, p += 4)
    data[i] = (77 * rgba[p]! + 150 * rgba[p + 1]! + 29 * rgba[p + 2]!) >> 8;
  return { width, height, data };
}

type Colour = NonNullable<CourtDefinition['ballColour']>;

/** Hue in degrees, saturation and value on 0–255, as the court's colour filter is written. */
function matches(r: number, g: number, b: number, c: Colour): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const v = max;
  const s = max === 0 ? 0 : ((max - min) * 255) / max;
  if (c.minValue !== undefined && v < c.minValue) return false;
  if (c.minSaturation !== undefined && s < c.minSaturation) return false;
  if (c.maxSaturation !== undefined && s > c.maxSaturation) return false;
  if (c.hueMin === undefined && c.hueMax === undefined) return true;
  if (max === min) return false;
  const d = max - min;
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const lo = c.hueMin ?? 0;
  const hi = c.hueMax ?? 360;
  return lo <= hi ? h >= lo && h <= hi : h >= lo || h <= hi;
}

/**
 * Small moving blobs that may be the ball or shuttle (P25): pixels that changed since the previous frame
 * and pass the court's colour filter, grouped into connected blobs within the size limits, strongest change
 * first. A moving object leaves two changed areas; the colour test on the current frame keeps the one where
 * it is now. Positions come back in video pixels (`scale` = video width / working width).
 */
export function ballCandidates(
  prev: GrayFrame,
  cur: GrayFrame,
  rgba: Uint8ClampedArray,
  o: MatchDetection['ball'],
  colour: CourtDefinition['ballColour'],
  scale: number,
): BallCandidate[] {
  const { width, height } = cur;
  const mask = new Uint8Array(width * height);
  const diff = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    const d = Math.abs(cur.data[i]! - prev.data[i]!);
    if (d < o.diffThreshold) continue;
    const p = i * 4;
    if (colour && !matches(rgba[p]!, rgba[p + 1]!, rgba[p + 2]!, colour)) continue;
    mask[i] = 1;
    diff[i] = d;
  }
  const blobs: BallCandidate[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue;
    let n = 0;
    let sx = 0;
    let sy = 0;
    let sd = 0;
    mask[start] = 2;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % width;
      const y = (i - x) / width;
      n += 1;
      sx += x;
      sy += y;
      sd += diff[i]!;
      const visit = (j: number) => {
        if (mask[j] !== 1) return;
        mask[j] = 2;
        stack.push(j);
      };
      if (x > 0) visit(i - 1);
      if (x < width - 1) visit(i + 1);
      if (y > 0) visit(i - width);
      if (y < height - 1) visit(i + width);
    }
    if (n < o.minAreaPx || n > o.maxAreaPx) continue;
    blobs.push({ x: (sx / n + 0.5) * scale, y: (sy / n + 0.5) * scale, score: sd / n / 255 });
  }
  return blobs.sort((a, b) => b.score - a.score).slice(0, o.maxCandidates);
}
