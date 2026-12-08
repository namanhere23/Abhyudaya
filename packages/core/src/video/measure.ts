import { analyseJump, type JumpAnalysis } from './jump';
import { countReps, type RepAnalysis } from './reps';
import { VideoAnalysisError, round, type VideoKind } from './signal';
import { analyseSprint, type SprintAnalysis } from './sprint';

/**
 * How a test is measured from video, from `video.analysis` in config: the kind of analysis and its settings.
 * The browser, the phone and the server all turn a pose signal into a result through `measureFromSignal`, so
 * the number a reviewer confirms is the number the server stores.
 */
export interface VideoTestSetup {
  kind: VideoKind;
  /** reps: the joint whose angle is followed. */
  joint?: 'elbow' | 'hip' | 'knee';
  low?: number;
  high?: number;
  minRepMs?: number;
  /** sprint: default line positions in metres (start, splits…, finish). */
  lines?: number[];
}

export interface VideoMeasurement {
  kind: VideoKind;
  /** The value that becomes the result, in the test's unit (cm, count or s). */
  value: number;
  confidence: number;
  outputs: JumpAnalysis | RepAnalysis | SprintAnalysis;
}

export function measureFromSignal(
  setup: VideoTestSetup,
  signal: readonly (number | null)[],
  o: { fps: number; minFps: number; lines?: readonly number[] },
): VideoMeasurement {
  const seen = signal.filter((v) => v !== null).length / Math.max(1, signal.length);
  if (setup.kind === 'jump') {
    const r = analyseJump(signal, { fps: o.fps, minFps: o.minFps });
    return { kind: 'jump', value: r.best.heightCm, confidence: round(r.confidence * seen, 2), outputs: r };
  }
  if (setup.kind === 'reps') {
    if (setup.low === undefined || setup.high === undefined)
      throw new VideoAnalysisError('bad_signal', 'Rep thresholds are not configured for this test');
    const r = countReps(signal, {
      fps: o.fps,
      minFps: o.minFps,
      low: setup.low,
      high: setup.high,
      minRepMs: setup.minRepMs ?? 0,
    });
    if (!r.reps.length)
      throw new VideoAnalysisError(
        'no_rep_cycle',
        'No complete movement cycle was detected. Check the selected exercise and the camera view.',
      );
    const share = r.count / r.reps.length;
    return { kind: 'reps', value: r.count, confidence: round(seen * (0.5 + share / 2), 2), outputs: r };
  }
  const lines = o.lines ?? setup.lines;
  if (!lines) throw new VideoAnalysisError('bad_signal', 'Mark the start and finish lines');
  const r = analyseSprint(signal, { fps: o.fps, minFps: o.minFps, lines });
  return { kind: 'sprint', value: round(r.totalMs / 1000, 2), confidence: round(seen, 2), outputs: r };
}
