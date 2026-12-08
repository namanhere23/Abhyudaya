import { describe, expect, it } from 'vitest';
import { countReps, frameValue, pushUpReview, type Landmark } from './index';

describe('push-up review', () => {
  it('links a cue to the first affected attempt and preserves historical classifications', () => {
    const analysis = {
      kind: 'reps',
      outputs: {
        reps: [
          { status: 'valid' },
          { status: 'partial', bottomFrame: 52 },
          { status: 'partial', bottomFrame: 79 },
        ],
      },
    };
    expect(pushUpReview('PUSH_UPS', analysis)).toEqual({
      valid: 1,
      total: 3,
      cues: [{ status: 'partial', rep: 2, frame: 52 }],
      coaching: { focus: 'depth', nextRep: 4 },
      pace: null,
      depth: null,
    });
    expect(pushUpReview('CURL_UPS', analysis)).toBeNull();
    expect(pushUpReview('PUSH_UPS', { kind: 'reps', outputs: {} })).toBeNull();
  });

  it('gives a progression for a complete set using only its recorded depth and timing', () => {
    const reps = [2467, 2433, 2667, 2600, 2533].map((durationMs, i) => ({
      status: 'valid',
      durationMs,
      minAngle: [84.2, 84.5, 85.1, 87.3, 81.5][i],
    }));
    expect(pushUpReview('PUSH_UPS', { kind: 'reps', outputs: { reps } })).toMatchObject({
      coaching: { focus: 'progress', nextRep: 6 },
      pace: { fastest: 2.4, slowest: 2.7 },
      depth: { deepest: 82, shallowest: 87 },
    });
  });

  it('prioritizes the most frequent issue and withholds a drill on an unassessable set', () => {
    const review = (statuses: string[]) =>
      pushUpReview('PUSH_UPS', {
        kind: 'reps',
        outputs: { reps: statuses.map((status, i) => ({ status, bottomFrame: i })) },
      });
    expect(review(['partial', 'too_fast', 'too_fast'])?.coaching?.focus).toBe('tempo');
    expect(review(['too_fast', 'partial'])?.coaching?.focus).toBe('depth');
    expect(review([])?.coaching).toBeNull();
  });

  it('never joins the halves of a rep across a tracking loss', () => {
    const r = countReps([170, 110, 75, null, null, null, null, 170], {
      fps: 30,
      minFps: 30,
      low: 90,
      high: 150,
      minRepMs: 0,
    });
    expect(r.reps).toHaveLength(0);
  });

  it('measures diagonal limbs in image space on a wide frame', () => {
    const pose: Landmark[] = [];
    pose[11] = { x: 0.25, y: 0 };
    pose[13] = { x: 0.5, y: 0.5 };
    pose[15] = { x: 0.75, y: 0 };
    expect(frameValue({ kind: 'reps' }, pose, 2)).toBeCloseTo(90);
  });
});
