import type { ReactNode } from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { cn } from '../../lib/cn';

export interface KpiTileProps {
  label: string;
  value: string;
  unit?: string;
  /** Change versus the comparison period, already formatted (e.g. "+3", "-1.2 s"). */
  delta?: string;
  /** Whether the change is good, bad or neutral for this measure (lower can be better). */
  deltaTone?: 'good' | 'bad' | 'neutral';
  deltaDirection?: 'up' | 'down' | 'flat';
  context?: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/**
 * KPI tile. The numeral is set in the condensed "scoreboard" face, the platform's one loud element; the
 * label and context stay small and quiet.
 */
export function KpiTile({
  label,
  value,
  unit,
  delta,
  deltaTone = 'neutral',
  deltaDirection = 'flat',
  context,
  footer,
  className,
}: KpiTileProps) {
  const Arrow = deltaDirection === 'up' ? ArrowUpRight : deltaDirection === 'down' ? ArrowDownRight : Minus;
  return (
    <div
      className={cn(
        'flex flex-col rounded-[var(--radius-card)] border border-line bg-surface px-5 pt-4 pb-4',
        className,
      )}
    >
      <p className="text-sm text-ink-muted">{label}</p>
      <p className="mt-2 flex items-baseline gap-1.5 text-ink">
        <span className="scoreboard text-[2.75rem]">{value}</span>
        {unit && <span className="scoreboard-unit text-base text-ink-muted">{unit}</span>}
      </p>
      {(delta || context) && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
          {delta && (
            <span
              className={cn(
                'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold tabular',
                deltaTone === 'good' && 'bg-good-soft text-good',
                deltaTone === 'bad' && 'bg-critical-soft text-critical',
                deltaTone === 'neutral' && 'bg-sunken text-ink-muted',
              )}
            >
              <Arrow aria-hidden className="size-3.5" />
              {delta}
            </span>
          )}
          {context}
        </p>
      )}
      {footer && <div className="mt-3 border-t border-line pt-2.5 text-xs">{footer}</div>}
    </div>
  );
}
