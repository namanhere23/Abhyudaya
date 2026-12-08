import type { Landmark } from '@khel/core';

/** Side-view motion illustration. Joint centres are the same points used to score the sample. */
export function SamplePose({ pose }: { pose: Landmark[] }) {
  const point = (i: number) => [pose[i]!.x * 1600, pose[i]!.y * 1000];
  const line = (...indices: number[]) => indices.map((i) => point(i).join(',')).join(' ');
  const [headX, headY] = point(0);
  return (
    <svg viewBox="0 0 1600 1000" aria-hidden className="absolute inset-0 size-full">
      <path d="M130 843 H1470" stroke="#63978b" strokeWidth="3" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <polyline points={line(32, 28, 26, 24, 12, 14, 16, 20)} stroke="#48726a" strokeWidth="34" />
        <polyline points={line(31, 27, 25, 23)} stroke="#8ab4ad" strokeWidth="40" />
        <polyline points={line(23, 11)} stroke="#4d8276" strokeWidth="100" />
        <polyline points={line(11, 0)} stroke="#81a79a" strokeWidth="36" />
        <ellipse
          cx={headX}
          cy={headY}
          rx="43"
          ry="52"
          fill="#a5c1b2"
          transform={`rotate(24 ${headX} ${headY})`}
        />
        <polyline points={line(11, 13, 15, 19)} stroke="#a3bab3" strokeWidth="40" />
        <polyline points={line(27, 25, 23, 11, 13, 15)} stroke="#5be6dd" strokeWidth="7" />
      </g>
      {[27, 25, 23, 11, 13, 15].map((i) => {
        const [cx, cy] = point(i);
        return <circle key={i} cx={cx} cy={cy} r={10} fill="#f5fff9" />;
      })}
    </svg>
  );
}
