import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CourtDefinition, Heatmap } from '@khel/core';
import { fmtNumber } from '../../lib/format';

/** Steps of the sequential ramp (`--chart-seq-1…7` in tokens.css): near zero lightest. */
const STEPS = 7;

const level = (seconds: number, max: number) =>
  Math.min(STEPS, Math.max(1, Math.ceil((STEPS * seconds) / max)));

/**
 * Where a player spent their time, seen from above with the far end at the top (P25). Cells are seconds on
 * one blue ramp shared by every player of the match, so the small multiples compare; empty cells stay blank.
 */
export function CourtHeatmap({
  heatmap,
  court,
  lines,
  max,
  label,
}: {
  heatmap: Heatmap;
  court: { width: number; length: number; netY: number };
  lines: CourtDefinition['lines'] | null;
  /** The largest cell of all players shown together. */
  max: number;
  label: string;
}) {
  const { t } = useTranslation();
  const [hover, setHover] = useState<{ x: number; y: number; seconds: number } | null>(null);
  const { cellM, cols, rows, originX, originY } = heatmap;
  const top = originY + rows * cellM;
  const width = cols * cellM;
  const height = rows * cellM;
  const flipY = (y: number) => top - y;
  const marks: [number, number, number, number][] = lines ?? [
    [0, 0, court.width, 0],
    [court.width, 0, court.width, court.length],
    [court.width, court.length, 0, court.length],
    [0, court.length, 0, 0],
    [0, court.netY, court.width, court.netY],
  ];
  return (
    <div className="relative rounded-md border border-line" onPointerLeave={() => setHover(null)}>
      <svg
        viewBox={`${originX} 0 ${width} ${height}`}
        className="block h-auto w-full rounded-md"
        role="img"
        aria-label={label}
      >
        <rect x={originX} y={0} width={width} height={height} fill="var(--surface)" />
        {heatmap.seconds.map((s, i) => {
          if (s <= 0 || max <= 0) return null;
          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = originX + col * cellM;
          const y = flipY(originY + (row + 1) * cellM);
          return (
            <rect
              key={i}
              x={x}
              y={y}
              width={cellM}
              height={cellM}
              fill={`var(--chart-seq-${level(s, max)})`}
              stroke="var(--surface)"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
              onPointerEnter={(e) => {
                const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                const cell = e.currentTarget.getBoundingClientRect();
                if (box)
                  setHover({ x: cell.left - box.left + cell.width / 2, y: cell.top - box.top, seconds: s });
              }}
            />
          );
        })}
        {marks.map(([x1, y1, x2, y2], i) => (
          <line
            key={i}
            x1={x1}
            y1={flipY(y1)}
            x2={x2}
            y2={flipY(y2)}
            stroke="var(--chart-axis)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        ))}
      </svg>
      {hover && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border border-line bg-surface px-2 py-1 text-xs whitespace-nowrap text-ink shadow"
          style={{ left: hover.x, top: hover.y - 4 }}
        >
          {t('match.heatmap.cell', { seconds: fmtNumber(hover.seconds, 1) })}
        </div>
      )}
    </div>
  );
}

/** The shared scale: lightest to darkest, from a moment to the longest time in one cell. */
export function HeatmapLegend({ max }: { max: number }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2 text-xs text-ink-muted">
      <span>{t('match.heatmap.less')}</span>
      <span className="flex" aria-hidden>
        {Array.from({ length: STEPS }, (_, i) => (
          <span
            key={i}
            className="h-3 w-5 first:rounded-s last:rounded-e"
            style={{ background: `var(--chart-seq-${i + 1})` }}
          />
        ))}
      </span>
      <span>{t('match.heatmap.more', { seconds: fmtNumber(max, 1) })}</span>
    </div>
  );
}
