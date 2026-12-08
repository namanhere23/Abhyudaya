import { z } from 'zod';
import { POSE, type Landmark } from './pose';
import { jointAngle, type Rep } from './reps';

/** A signed perpendicular distance in the image plane. Positive means towards the bottom
 * of the image, regardless of which direction the athlete faces. */
export function pushUpBodyLine(frame: readonly Landmark[] | null, aspect: number) {
  if (!frame || !Number.isFinite(aspect) || aspect <= 0) return null;
  let best: { shoulder: Landmark; hip: Landmark; ankle: Landmark; offset: number; quality: number } | null =
    null;
  for (const side of [0, 1] as const) {
    const shoulder = frame[POSE.shoulder[side]],
      hip = frame[POSE.hip[side]];
    const knee = frame[POSE.knee[side]],
      ankle = frame[POSE.ankle[side]];
    if (!shoulder || !hip || !knee || !ankle) continue;
    const points = [shoulder, hip, knee, ankle];
    if (!points.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) continue;
    const quality = Math.min(...points.map((p) => p.visibility ?? 1));
    if (!(quality >= 0.65) || (best && quality <= best.quality)) continue;
    const dx = (ankle.x - shoulder.x) * aspect,
      dy = ankle.y - shoulder.y;
    const length = Math.hypot(dx, dy);
    // Require an elongated, mostly horizontal profile. Wide shoulder separation is
    // evidence of an oblique/end-on view. Folded legs invalidate a toe-plank reference.
    if (length < 0.22 || Math.abs(dx) < Math.abs(dy)) continue;
    const far = frame[POSE.shoulder[1 - side]!];
    if (
      far &&
      (far.visibility ?? 1) >= 0.65 &&
      Math.hypot((far.x - shoulder.x) * aspect, far.y - shoulder.y) > length * 0.25
    )
      continue;
    const metric = (p: Landmark) => ({ x: p.x * aspect, y: p.y });
    if ((jointAngle(metric(hip), metric(knee), metric(ankle)) ?? 0) < 150) continue;
    const hx = (hip.x - shoulder.x) * aspect,
      hy = hip.y - shoulder.y;
    const along = (hx * dx + hy * dy) / (length * length);
    if (along < 0.15 || along > 0.85) continue;
    const offset = (Math.sign(dx) * (dx * hy - dy * hx)) / (length * length);
    if (Math.abs(offset) <= 0.5) best = { shoulder, hip, ankle, offset, quality };
  }
  return best;
}

const finding = z.object({
  kind: z.enum(['hipsLow', 'hipsHigh']),
  rep: z.number().int().positive(),
  startFrame: z.number().int().nonnegative(),
  endFrame: z.number().int().nonnegative(),
  peakFrame: z.number().int().nonnegative(),
});
export const alignmentReport = z.object({
  assessedReps: z.number().int().nonnegative(),
  totalReps: z.number().int().nonnegative(),
  findings: z.array(finding),
});
export const alignmentSettings = z.object({
  offsetFraction: z.number().positive().max(0.5),
  holdMs: z.number().positive(),
  minCoverage: z.number().positive().max(1),
});

export function assessPushUpAlignment(
  signal: readonly (number | null)[],
  reps: readonly Rep[],
  fps: number,
  settings: z.infer<typeof alignmentSettings>,
): z.infer<typeof alignmentReport> {
  const findings: z.infer<typeof finding>[] = [];
  let assessedReps = 0;
  for (const [index, rep] of reps.entries()) {
    const { startFrame, endFrame } = rep;
    const samples = signal.slice(startFrame, endFrame + 1);
    if (samples.filter((x) => x != null).length < (endFrame - startFrame + 1) * settings.minCoverage)
      continue;
    assessedReps++;
    // Keep the strongest sustained example of each direction per rep. A tracking gap breaks a run.
    for (const kind of ['hipsLow', 'hipsHigh'] as const) {
      const sign = kind === 'hipsLow' ? 1 : -1;
      let start = 0,
        peak = 0,
        magnitude = 0,
        best = 0;
      let example: z.infer<typeof finding> | undefined;
      for (let f = startFrame; f <= endFrame + 1; f++) {
        const v = f <= endFrame ? signal[f] : null;
        if (v != null && v * sign >= settings.offsetFraction) {
          if (!magnitude) start = f;
          if (v * sign > magnitude) {
            magnitude = v * sign;
            peak = f;
          }
        } else {
          if (magnitude > best && (f - start) * 1000 >= fps * settings.holdMs) {
            best = magnitude;
            example = { kind, rep: index + 1, startFrame: start, endFrame: f - 1, peakFrame: peak };
          }
          magnitude = 0;
        }
      }
      if (example) findings.push(example);
    }
  }
  return {
    assessedReps,
    totalReps: reps.length,
    findings: findings.sort((a, b) => a.peakFrame - b.peakFrame),
  };
}
