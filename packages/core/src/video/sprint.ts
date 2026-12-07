import { VideoAnalysisError, assertFrameRate, fillGaps, round } from './signal';

/**
 * Sprint timing from line crossings (FR-VID-04). The input is the athlete's position along the track per
 * frame (e.g. the hip, in metres after the reviewer marks two lines, or in pixels with the lines in pixels).
 * Each line's crossing time is interpolated between the two frames either side of it, so timing resolution
 * is finer than one frame.
 */

export interface SprintOptions {
  fps: number;
  minFps: number;
  /** Line positions in the same unit as the positions, in running order (start, splits…, finish). */
  lines: readonly number[];
}

export interface LineCrossing {
  line: number;
  /** Fractional frame index. */
  frame: number;
  /** Time from the first line. */
  ms: number;
}

export interface SprintAnalysis {
  crossings: LineCrossing[];
  /** Time between consecutive lines. */
  splitsMs: number[];
  totalMs: number;
}

export function analyseSprint(positions: readonly (number | null)[], o: SprintOptions): SprintAnalysis {
  assertFrameRate('sprint', o.fps, o.minFps);
  if (o.lines.length < 2)
    throw new VideoAnalysisError('bad_signal', 'Mark at least a start and a finish line');
  const dir = Math.sign(o.lines[o.lines.length - 1]! - o.lines[0]!);
  if (!dir) throw new VideoAnalysisError('bad_signal', 'The start and finish lines are in the same place');
  const p = fillGaps(positions, Math.round(o.fps / 10));
  const frames: number[] = [];
  let from = 0;
  for (const line of o.lines) {
    let found: number | null = null;
    for (let i = from; i < p.length - 1; i++) {
      const a = p[i];
      const b = p[i + 1];
      if (a === null || a === undefined || b === null || b === undefined) continue;
      if ((a - line) * dir < 0 && (b - line) * dir >= 0) {
        found = i + (line - a) / (b - a);
        from = i;
        break;
      }
    }
    if (found === null)
      throw new VideoAnalysisError('no_event', `The athlete was not seen crossing the line at ${line}`);
    frames.push(found);
  }
  const ms = (f: number) => ((f - frames[0]!) / o.fps) * 1000;
  const crossings = o.lines.map((line, i) => ({
    line,
    frame: round(frames[i]!, 3),
    ms: round(ms(frames[i]!), 1),
  }));
  const splitsMs = crossings.slice(1).map((c, i) => round(c.ms - crossings[i]!.ms, 1));
  return { crossings, splitsMs, totalMs: crossings.at(-1)!.ms };
}
