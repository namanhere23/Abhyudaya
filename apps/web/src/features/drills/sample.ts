import type { Landmark } from '@khel/core';

export type TrackedClip = { frames: (Landmark[] | null)[]; fps: number; aspect: number };
/** Render an explicitly illustrative skeleton from demo-only timed angle keyframes. */
export function sampleClip({ fps, keyframes }: { fps: number; keyframes: [number, number][] }): TrackedClip {
  const aspect = 1.6;
  const frames = Array.from({ length: Math.round(keyframes.at(-1)![0] * fps) + 1 }, (_, i) => {
    const time = i / fps;
    const end = keyframes.findIndex((k) => k[0] >= time);
    const a = keyframes[Math.max(0, end - 1)]!,
      b = keyframes[end < 0 ? keyframes.length - 1 : end]!;
    const theta = ((a[1] + ((b[1] - a[1]) * (time - a[0])) / (b[0] - a[0] || 1)) * Math.PI) / 180;
    const bend = (Math.PI - theta) / 2;
    const wristX = 0.73,
      floor = 0.82,
      arm = 0.23;
    const elbowX = wristX - (arm * Math.sin(bend)) / aspect;
    const elbowY = floor - arm * Math.cos(bend);
    const shoulderY = floor - 2 * arm * Math.cos(bend);
    const frame: Landmark[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
    frame[0] = { x: wristX + 0.075, y: shoulderY - 0.048 };
    for (const side of [0, 1]) {
      const dx = side * -0.027;
      for (const [idx, x, y] of [
        [11, wristX, shoulderY],
        [13, elbowX, elbowY],
        [15, wristX, floor],
        [19, wristX + 0.043, floor],
        [23, 0.47, shoulderY + (0.74 - shoulderY) * 0.45],
        [25, 0.31, shoulderY + (0.74 - shoulderY) * 0.73],
        [27, 0.16, 0.74],
        [29, 0.145, 0.732],
        [31, 0.18, floor],
      ] as const)
        frame[idx + side] = { x: x + dx, y: y - side * 0.022, visibility: 1 };
    }
    return frame;
  });
  return { frames, fps, aspect };
}
