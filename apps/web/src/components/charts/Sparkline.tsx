/** Tiny inline trend (no axes). Always pair it with the number it summarises. */
export function Sparkline({
  values,
  label,
  width = 96,
  height = 28,
}: {
  values: number[];
  label: string;
  width?: number;
  height?: number;
}) {
  const xs = values.filter((v) => Number.isFinite(v));
  if (xs.length < 2) return null;
  const min = Math.min(...xs);
  const max = Math.max(...xs);
  const span = max - min || 1;
  const pts = xs.map(
    (v, i) => [3 + (i * (width - 6)) / (xs.length - 1), 3 + (1 - (v - min) / span) * (height - 6)] as const,
  );
  const last = pts[pts.length - 1]!;
  return (
    <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <polyline
        points={pts.map((p) => p.join(',')).join(' ')}
        fill="none"
        stroke="var(--chart-1)"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle
        cx={last[0]}
        cy={last[1]}
        r={3}
        fill="var(--chart-1)"
        stroke="var(--surface)"
        strokeWidth={1.5}
      />
    </svg>
  );
}
