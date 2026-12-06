import { useTranslation } from 'react-i18next';
import { CircleCheck, CircleDashed, Eye, PauseCircle, TrendingDown, type LucideIcon } from 'lucide-react';
import type { ProgressStatus } from '@khel/core';
import { cn } from '../../lib/cn';

/** Status colour is reserved for status and always paired with an icon and a label (PRD §13.5). */
export const STATUS_STYLE: Record<ProgressStatus, { icon: LucideIcon; className: string }> = {
  on_track: { icon: CircleCheck, className: 'bg-good-soft text-good' },
  watch: { icon: Eye, className: 'bg-watch-soft text-watch' },
  stalled: { icon: PauseCircle, className: 'bg-serious-soft text-serious' },
  declining: { icon: TrendingDown, className: 'bg-critical-soft text-critical' },
  insufficient_data: { icon: CircleDashed, className: 'bg-none-soft text-none' },
};

export function StatusChip({
  status,
  size = 'md',
  className,
}: {
  status: ProgressStatus;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const { t } = useTranslation();
  const s = STATUS_STYLE[status];
  const Icon = s.icon;
  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex items-center gap-1 rounded-full font-semibold whitespace-nowrap',
        size === 'sm' ? 'h-6 px-2 text-xs' : 'h-7 px-2.5 text-sm',
        s.className,
        className,
      )}
    >
      <Icon aria-hidden className={size === 'sm' ? 'size-3.5' : 'size-4'} strokeWidth={2.25} />
      {t(`status.${status}`)}
    </span>
  );
}

export type BadgeTone = 'neutral' | 'action' | 'insight';
const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-sunken text-ink-muted border-line',
  action: 'bg-action-soft text-action border-transparent',
  insight: 'bg-insight-soft text-insight border-transparent',
};

/** Neutral metadata tag (never a status). */
export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center rounded-full border px-2 text-xs font-medium whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
