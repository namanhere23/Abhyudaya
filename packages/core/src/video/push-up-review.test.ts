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
    });
    expect(pushUpReview('CURL_UPS', analysis)).toBeNull();
    expect(pushUpReview('PUSH_UPS', { kind: 'reps', outputs: {} })).toBeNull();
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
