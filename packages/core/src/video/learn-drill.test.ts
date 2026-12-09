import { describe, expect, it } from 'vitest';
import { learnDrill, suggestRep } from './learn-drill';
import { scoreDrill } from './drill-score';
import type { Landmark } from './pose';

// Independent performances, with different arm lengths, positions, and timing.
function press(reps: number, samples: number, reach = 1, scale = 1, shift = 0) {
  return Array.from({ length: reps * samples + 1 }, (_, i) => {
    const progress = (1 - Math.cos((2 * Math.PI * i) / samples)) / 2;
    const angle = (progress * reach * Math.PI) / 2;
    const frame: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
    for (const side of [0, 1]) {
      const x = 0.45 + side * 0.1;
      const elbowX = x + (side ? 1 : -1) * 0.11 * Math.cos(angle);
      const elbowY = 0.45 - 0.11 * Math.sin(angle);
      for (const [id, px, py] of [
        [11, x, 0.45],
        [13, elbowX, elbowY],
        [15, elbowX, elbowY - 0.11],
        [23, x, 0.7],
      ] as const)
        frame[id + side] = { x: px * scale + shift, y: py * scale, visibility: 1 };
    }
    return frame;
  });
}
describe('learn an exercise from a separate coach recording', () => {
  const coach = press(3, 40);
  it('learns a complete movement without using the exercise name or an existing rule', () => {
    const range = suggestRep(coach, 1);
    expect(range).not.toBeNull();
    const learned = learnDrill(coach, 1, range!, 15);
    expect(learned.ok).toBe(true);
    if (!learned.ok) throw new Error(learned.reason);
    const athlete = press(2, 66, 1, 0.8, 0.12);
    expect(scoreDrill(learned.rule, athlete, 20, 1).count).toBe(2);
    const partial = scoreDrill(learned.rule, press(2, 35, 0.5), 20, 1);
    expect(partial.count).toBe(0);
    expect(partial.attempts.some((a) => a.status === 'missed')).toBe(true);
    const oneArm = athlete.map((frame) =>
      frame.map((p, i) => ([12, 14, 16].includes(i) ? athlete[0]![i]! : p)),
    );
    expect(scoreDrill(learned.rule, oneArm, 20, 1).count).toBe(0);
    expect(
      scoreDrill(
        learned.rule,
        athlete.map((f, i) => (i % 4 ? f : null)),
        20,
        1,
      ).count,
    ).toBe(0);
  });
  it('declines invisible, stationary and half-finished coach examples', () => {
    expect(suggestRep(press(1, 40, 0), 1)).toBeNull();
    expect(learnDrill(coach, 1, { first: 0, last: 20 }, 15).ok).toBe(false);
    expect(
      learnDrill(
        coach.map(() => null),
        1,
        { first: 0, last: 40 },
        15,
      ).ok,
    ).toBe(false);
  });
});
