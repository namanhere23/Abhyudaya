import { useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { CourtCalibration, CourtDefinition, Point } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { courtLines } from './pipeline';

/**
 * Court marking over a paused frame (P25). The coach clicks the court's points in the configured order (or
 * skips one that is hidden); after four the fitted court is drawn over the picture, so a wrong click shows at
 * once. Keyboard: arrows move the cross (Shift for larger steps), Enter marks.
 */

export interface Marks {
  clicks: Record<string, Point>;
  /** Points the coach could not see, in the order they were passed over. */
  skipped: string[];
}

/** The next court point to mark: the first in the configured order neither marked nor skipped. */
export const nextPoint = (court: Pick<CourtDefinition, 'calibration'>, m: Marks) =>
  court.calibration.find((id) => !(id in m.clicks) && !m.skipped.includes(id)) ?? null;

export const pointName = (t: TFunction, id: string) => t(`match.point.${id}`, { defaultValue: id });

/** Undoes the latest mark or skip: points are taken in order, so the later one in that order is the latest. */
export function undoMark(court: Pick<CourtDefinition, 'calibration'>, m: Marks): Marks {
  const clicked = Object.keys(m.clicks);
  const lastClick = clicked[clicked.length - 1];
  const lastSkip = m.skipped[m.skipped.length - 1];
  const skipAt = lastSkip ? court.calibration.indexOf(lastSkip) : -1;
  const clickAt = lastClick ? court.calibration.indexOf(lastClick) : -1;
  if (skipAt > clickAt) return { ...m, skipped: m.skipped.slice(0, -1) };
  if (!lastClick) return m;
  const clicks = { ...m.clicks };
  delete clicks[lastClick];
  return { ...m, clicks };
}

export function MarkingControls({
  court,
  marks,
  onChange,
}: {
  court: CourtDefinition;
  marks: Marks;
  onChange: (m: Marks) => void;
}) {
  const { t } = useTranslation();
  const next = nextPoint(court, marks);
  const any = Object.keys(marks.clicks).length > 0 || marks.skipped.length > 0;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium text-ink" aria-live="polite">
        {next
          ? t('match.court.clickPoint', {
              point: pointName(t, next),
              n: court.calibration.indexOf(next) + 1,
              total: court.calibration.length,
            })
          : t('match.court.allMarked')}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={!next}
          onClick={() => next && onChange({ ...marks, skipped: [...marks.skipped, next] })}
        >
          {t('match.court.skip')}
        </Button>
        <Button size="sm" variant="ghost" disabled={!any} onClick={() => onChange(undoMark(court, marks))}>
          {t('match.court.undo')}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={!any}
          onClick={() => onChange({ clicks: {}, skipped: [] })}
        >
          {t('match.court.clear')}
        </Button>
      </div>
    </div>
  );
}

/** The marks and the fitted court, drawn in video pixels over the video (absolutely positioned). */
export function CourtOverlay({
  court,
  size,
  marks,
  onChange,
  calibration,
}: {
  court: CourtDefinition;
  size: { width: number; height: number };
  marks: Marks;
  onChange: (m: Marks) => void;
  calibration: CourtCalibration | null;
}) {
  const { t } = useTranslation();
  const [cursor, setCursor] = useState<Point>([size.width / 2, size.height / 2]);
  const [focused, setFocused] = useState(false);
  const next = nextPoint(court, marks);
  const r = Math.max(size.width, size.height) / 160;

  const place = (p: Point) => {
    if (!next) return;
    onChange({ ...marks, clicks: { ...marks.clicks, [next]: [Math.round(p[0]), Math.round(p[1])] } });
  };
  const onClick = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const p: Point = [
      ((e.clientX - box.left) * size.width) / box.width,
      ((e.clientY - box.top) * size.height) / box.height,
    ];
    setCursor(p);
    place(p);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const step = (e.shiftKey ? 20 : 2) * Math.max(1, size.width / 960);
    const moves: Record<string, Point> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const d = moves[e.key];
    if (d) {
      e.preventDefault();
      setCursor(([x, y]) => [
        Math.min(size.width, Math.max(0, x + d[0])),
        Math.min(size.height, Math.max(0, y + d[1])),
      ]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      place(cursor);
    }
  };

  return (
    <svg
      viewBox={`0 0 ${size.width} ${size.height}`}
      className="absolute inset-0 size-full cursor-crosshair outline-none focus-visible:ring-4 focus-visible:ring-action"
      role="application"
      aria-label={t('match.court.canvasLabel')}
      tabIndex={0}
      onClick={onClick}
      onKeyDown={onKey}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      data-testid="court-marker"
    >
      {calibration &&
        courtLines(court, calibration.courtToImage).map(([a, b], i) => (
          <g key={i}>
            <line
              x1={a[0]}
              y1={a[1]}
              x2={b[0]}
              y2={b[1]}
              stroke="black"
              strokeOpacity={0.6}
              strokeWidth={4}
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={a[0]}
              y1={a[1]}
              x2={b[0]}
              y2={b[1]}
              stroke="white"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
      {Object.entries(marks.clicks).map(([id, [x, y]]) => (
        <g key={id}>
          <circle
            cx={x}
            cy={y}
            r={r}
            fill="white"
            stroke="black"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={x + r * 1.4}
            y={y - r * 1.4}
            fontSize={r * 2.6}
            fill="white"
            stroke="black"
            strokeWidth={r / 5}
            paintOrder="stroke"
          >
            {court.calibration.indexOf(id) + 1}
          </text>
        </g>
      ))}
      {focused && next && (
        <g stroke="white" strokeWidth={1.5}>
          <line
            x1={cursor[0] - r * 3}
            y1={cursor[1]}
            x2={cursor[0] + r * 3}
            y2={cursor[1]}
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={cursor[0]}
            y1={cursor[1] - r * 3}
            x2={cursor[0]}
            y2={cursor[1] + r * 3}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      )}
    </svg>
  );
}
