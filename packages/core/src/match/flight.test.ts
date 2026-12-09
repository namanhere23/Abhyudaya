import { describe, expect, it } from 'vitest';
import { fitFlight, flightPositions, project, type Point, type Vec3 } from './index';
import { cameraLookingAt, seeded } from './synthetic';
import { TEST_MATCH_SETTINGS } from './testing';

const FPS = 30;
const cam = cameraLookingAt([3.05, -4, 5], [3.05, 7, 0], 1500, 1920, 1080);

function observe(p0: Vec3, v0: Vec3, seconds: number, terminal: number | null, noisePx: number) {
  const rand = seeded(11);
  const n = Math.round(seconds * FPS);
  const times = Array.from({ length: n + 1 }, (_, i) => i / FPS);
  const truth = flightPositions(p0, v0, times, terminal);
  const frames = times.map((_, i) => i);
  const points = truth.map((p) => {
    const q = project(cam, p)!;
    return [q[0] + (rand() * 2 - 1) * noisePx, q[1] + (rand() * 2 - 1) * noisePx] as Point;
  });
  return { truth, frames, points };
}

describe('3D flight from one camera (P25-T03)', () => {
  it('recovers the height and speed of a ball between a hit and a bounce', () => {
    const p0: Vec3 = [2.5, 2, 1.1];
    const v0: Vec3 = [0.6, 10, 4.5];
    // 1.1 s of flight ends about 12 cm above the floor, where the bounce comes next.
    const { truth, frames, points } = observe(p0, v0, 1.1, null, 1);
    const fit = fitFlight(
      cam,
      {
        frames,
        points,
        fps: FPS,
        start: { kind: 'player', at: [2.5, 1.8], heightM: 1 },
        end: { kind: 'floor' },
        terminalMs: null,
      },
      TEST_MATCH_SETTINGS.flight,
    );
    const top = Math.max(...truth.map((p) => p[2]));
    expect(fit.ok).toBe(true);
    expect(fit.rmsPx).toBeLessThan(2);
    expect(Math.abs(fit.maxHeightM - top)).toBeLessThan(0.3);
    expect(Math.abs(fit.speedKmh - Math.hypot(...v0) * 3.6)).toBeLessThan(5);
    expect(fit.path).toHaveLength(frames.length);
  });

  it('fits a shuttle clear with air drag, which a drag-free model cannot follow', () => {
    const terminal = TEST_MATCH_SETTINGS.flight.terminalMs.shuttle!;
    const p0: Vec3 = [3, 2.2, 2.4];
    const v0: Vec3 = [0.3, 24, 14];
    const { truth, frames, points } = observe(p0, v0, 1.6, terminal, 1);
    const end = truth[truth.length - 1]!;
    const input = {
      frames,
      points,
      fps: FPS,
      start: { kind: 'player' as const, at: [3, 2.2] as Point, heightM: 2.4 },
      end: { kind: 'player' as const, at: [end[0], end[1]] as Point, heightM: end[2] },
    };
    const drag = fitFlight(cam, { ...input, terminalMs: terminal }, TEST_MATCH_SETTINGS.flight);
    const top = Math.max(...truth.map((p) => p[2]));
    expect(drag.ok).toBe(true);
    expect(Math.abs(drag.maxHeightM - top)).toBeLessThan(0.5);
    const noDrag = fitFlight(cam, { ...input, terminalMs: null }, TEST_MATCH_SETTINGS.flight);
    expect(noDrag.rmsPx).toBeGreaterThan(drag.rmsPx);
  });

  it('integrates drag consistently with the closed form when drag is negligible', () => {
    const p0: Vec3 = [0, 0, 1];
    const v0: Vec3 = [1, 5, 3];
    const [a] = flightPositions(p0, v0, [0.5], null);
    const [b] = flightPositions(p0, v0, [0.5], 1e6);
    for (let k = 0; k < 3; k++) expect(b![k]).toBeCloseTo(a![k]!, 4);
  });
});
