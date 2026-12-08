import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';

/**
 * The Abhyudaya mark: a sun rising over two running-track lanes. "Abhyudaya" means rise; the lanes are
 * where it happens. Lanes take `currentColor` so the mark works on the rail, on paper and in dark mode;
 * the sun is the one place saffron appears in the console chrome.
 */
export function BrandMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <path d="M8 46a24 24 0 0 1 48 0" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <path
        d="M18.5 46a13.5 13.5 0 0 1 27 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
        opacity="0.55"
      />
      <circle cx="32" cy="43" r="5.5" fill="var(--brand-saffron)" />
      <path d="M6 55h52" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

/** Mark plus bilingual wordmark: the name in the reading language, the other script beneath it. */
export function BrandLockup({
  className,
  markClassName,
  inverse,
  compact,
}: {
  className?: string;
  markClassName?: string;
  inverse?: boolean;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <BrandMark className={cn('size-8 shrink-0', inverse ? 'text-white' : 'text-action', markClassName)} />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className={cn('text-[17px] font-bold tracking-tight', inverse ? 'text-white' : 'text-ink')}>
            {t('app.name')}
          </span>
          <span className={cn('mt-1 text-xs font-medium', inverse ? 'text-rail-ink' : 'text-ink-subtle')}>
            {t('app.nameAlt')}
          </span>
        </span>
      )}
    </span>
  );
}
