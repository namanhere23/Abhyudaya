import { describe, expect, it } from 'vitest';
import { assessPushUpAlignment, pushUpBodyLine, type Landmark, type Rep } from './index';

function pose(y: number, mirror = false) {
  const frame: Landmark[] = [];
  for (const [id, x, h] of [
    [11, 0.1, 0.5],
    [23, 0.5, y],
    [25, 0.7, (y + 0.5) / 2],
    [27, 0.9, 0.5],
  ] as const) {
    frame[id] = { x: mirror ? 1 - x : x, y: h, visibility: 0.95 };
  }
  return frame;
}
const settings = { offsetFraction: 0.065, holdMs: 250, minCoverage: 0.7 };
const rep: Rep = {
  startFrame: 5,
  endFrame: 24,
  bottomFrame: 15,
  minAngle: 85,
  durationMs: 1000,
  status: 'valid',
};
describe('side-view hip alignment', () => {
  it('preserves signed distance when mirrored and corrects non-square frames', () => {
    for (const mirror of [true, false]) {
      expect(pushUpBodyLine(pose(0.5, mirror), 1)?.offset).toBeCloseTo(0);
      expect(pushUpBodyLine(pose(0.58, mirror), 1)?.offset).toBeCloseTo(0.1);
      expect(pushUpBodyLine(pose(0.42, mirror), 2)?.offset).toBeCloseTo(-0.05);
    }
  });
  it('skips occluded ankles, bent knees and end-on views', () => {
    const frame = pose(0.5);
    frame[27]!.visibility = 0.2;
    expect(pushUpBodyLine(frame, 1)).toBeNull();
    frame[27]!.visibility = 1;
    frame[25]!.y = 0.82;
    expect(pushUpBodyLine(frame, 1)).toBeNull();
    frame[25]!.y = 0.5;
    frame[12] = { x: 0.4, y: 0.5, visibility: 1 };
    expect(pushUpBodyLine(frame, 1)).toBeNull();
  });
  it('links sustained deviations to the peak frame inside the rep and excludes setup', () => {
    const signal = [
      ...Array(5).fill(0.4),
      ...Array(5).fill(0),
      0.1,
      0.11,
      0.15,
      0.12,
      0.1,
      ...Array(5).fill(0),
      ...Array(5).fill(-0.1),
    ];
    expect(assessPushUpAlignment(signal, [rep], 20, settings)).toEqual({
      assessedReps: 1,
      totalReps: 1,
      findings: [
        { kind: 'hipsLow', rep: 1, startFrame: 10, endFrame: 14, peakFrame: 12 },
        { kind: 'hipsHigh', rep: 1, startFrame: 20, endFrame: 24, peakFrame: 20 },
      ],
    });
  });
  it('does not stitch deviations across gaps or clear a rep with insufficient coverage', () => {
    const signal = Array<number | null>(25).fill(0);
    signal.splice(8, 7, 0.1, 0.1, 0.1, null, 0.1, 0.1, 0.1);
    expect(assessPushUpAlignment(signal, [rep], 20, settings).findings).toEqual([]);
    signal.fill(null, 8, 20);
    expect(assessPushUpAlignment(signal, [rep], 20, settings)).toEqual({
      assessedReps: 0,
      totalReps: 1,
      findings: [],
    });
  });
});
