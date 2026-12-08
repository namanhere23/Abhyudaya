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
  grouped?: boolean;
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
  grouped = false,
}: KpiTileProps) {
  const Arrow = deltaDirection === 'up' ? ArrowUpRight : deltaDirection === 'down' ? ArrowDownRight : Minus;
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col px-4 py-4 sm:px-5',
        !grouped && 'rounded-[var(--radius-card)] border border-line bg-surface',
        className,
      )}
    >
      <p className="text-sm text-ink-muted">{label}</p>
      <p className="mt-2 flex items-baseline gap-1.5 text-ink">
        <span className="scoreboard text-[clamp(1.75rem,3vw,2.6rem)] [overflow-wrap:anywhere]">{value}</span>
        {unit && <span className="scoreboard-unit text-base text-ink-muted">{unit}</span>}
      </p>
      {(delta || context) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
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
        </div>
      )}
      {footer && <div className="mt-3 border-t border-line pt-2.5 text-xs">{footer}</div>}
    </div>
  );
}
