import { useTranslation } from 'react-i18next';
import type { CoachCategory, ReviewFigures } from '@khel/api-client';
import { cn } from '../../lib/cn';

/** Two decimals with a sign, Indian grouping; a dash when missing. */
export const fmtSigned = (v: number | null | undefined) =>
  v === null || v === undefined
    ? '—'
    : `${v > 0 ? '+' : ''}${(Math.round(v * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

/** A share (0–1) as a whole percentage. */
export const fmtPct = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`;

const TONE: Record<CoachCategory, string> = {
  above: 'bg-good-soft text-good',
  as_expected: 'bg-sunken text-ink',
  below: 'bg-watch-soft text-watch',
  insufficient: 'bg-none-soft text-none',
};

/** The development category in words, never colour alone; "below" uses the watch tone, not an alarm. */
export function CategoryBadge({ category, className }: { category: CoachCategory; className?: string }) {
  const { t } = useTranslation();
  return (
    <span
      data-category={category}
      className={cn(
        'inline-flex h-6 items-center rounded-full px-2 text-xs font-medium',
        TONE[category],
        className,
      )}
    >
      {t(`coaching.category.${category}`)}
    </span>
  );
}

/** An estimate with its 80% range on one line; the range is always shown with the estimate (PRD §13.6). */
export function Figures({
  label,
  f,
  probability,
}: {
  label: string;
  f: ReviewFigures;
  probability?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-ink-muted">{label}</span>
        <CategoryBadge category={f.category} />
      </div>
      {f.estimate !== null && (
        <p className="text-sm text-ink tabular">
          {t('coaching.review.range', {
            estimate: fmtSigned(f.estimate),
            lower: fmtSigned(f.lower),
            upper: fmtSigned(f.upper),
          })}
        </p>
      )}
      {probability && f.probabilityAbove !== null && (
        <p className="text-xs text-ink-muted tabular">
          {t('coaching.review.probability', { p: Math.round(f.probabilityAbove * 100) })}
        </p>
      )}
      {f.influenceFlipped && <p className="text-xs text-ink-muted">{t('coaching.review.influence')}</p>}
    </div>
  );
}

/** The fixed methodology note shown beside every review and funnel. */
export function Methodology() {
  const { t } = useTranslation();
  return (
    <p role="note" className="max-w-[80ch] text-sm text-ink-muted">
      {t('coaching.methodology')}
    </p>
  );
}
