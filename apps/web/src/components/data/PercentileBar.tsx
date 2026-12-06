import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';

export interface PercentileBarProps {
  /** 0–100 */
  percentile: number;
  label: string;
  /** Raw measurement shown alongside, already formatted ("6.82 s"). */
  valueText?: string;
  /** Optional reference band (e.g. selection standard), in percentiles. */
  band?: { from: number; to: number; label: string };
  className?: string;
}

/**
 * Percentile bar (PRD §13.6: percentile bars, not radar charts). Quartile ticks give context without
 * colour-coding status.
 */
export function PercentileBar({ percentile, label, valueText, band, className }: PercentileBarProps) {
  const { t } = useTranslation();
  const p = Math.max(0, Math.min(100, Math.round(percentile)));
  const description = t('chart.percentileOf', { value: p });
  return (
    <div className={cn('grid grid-cols-[minmax(7rem,10rem)_1fr_auto] items-center gap-3', className)}>
      <span className="truncate text-sm text-ink">{label}</span>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p}
        aria-valuetext={valueText ? `${valueText}, ${description}` : description}
        className="relative h-2.5 rounded-full bg-sunken"
      >
        {band && (
          <div
            title={band.label}
            className="absolute inset-y-0 rounded-full bg-action-soft outline outline-1 outline-line-strong"
            style={{ left: `${band.from}%`, width: `${Math.max(0, band.to - band.from)}%` }}
          />
        )}
        {[25, 50, 75].map((q) => (
          <span
            key={q}
            aria-hidden
            className="absolute inset-y-0 w-px bg-line-strong"
            style={{ left: `${q}%` }}
          />
        ))}
        <div className="absolute inset-y-0 left-0 rounded-full bg-action/80" style={{ width: `${p}%` }} />
        <span
          data-testid="percentile-marker"
          aria-hidden
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-action"
          style={{ left: `${p}%` }}
        />
      </div>
      <span aria-hidden className="scoreboard w-10 text-end text-lg">
        {p}
      </span>
    </div>
  );
}
