import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';

/** Flat surface with a 1 px border (no shadow: only overlays cast shadows). */
export function Card({ className, ...rest }: HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn('min-w-0 rounded-[var(--radius-card)] border border-line bg-surface', className)}
      {...rest}
    />
  );
}

/** Card header. `title` should state the finding where the card shows data (PRD §13.6). */
export function CardHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        'flex flex-wrap items-start justify-between gap-x-5 gap-y-3 border-b border-line px-4 py-4 sm:px-5',
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="text-base leading-snug font-semibold text-ink">{title}</h2>
        {description && (
          <p className="mt-1 max-w-[70ch] text-sm leading-relaxed text-ink-muted">{description}</p>
        )}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('min-w-0 px-4 py-4 sm:px-5', className)} {...rest} />;
}
