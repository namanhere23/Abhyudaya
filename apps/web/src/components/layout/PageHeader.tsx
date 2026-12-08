import type { ReactNode } from 'react';
import { MapPin } from 'lucide-react';
import './page-header.css';

/** Shared page hierarchy. Actions wrap below the heading before content becomes cramped. */
export function PageHeader({
  title,
  intro,
  actions,
  variant = 'compact',
  eyebrow,
  scope,
}: {
  title: string;
  intro?: string;
  actions?: ReactNode;
  variant?: 'compact' | 'overview';
  eyebrow?: string;
  scope?: string;
}) {
  if (variant === 'overview') {
    return (
      <header className="overview-header">
        <svg
          className="overview-lanes"
          viewBox="0 0 520 235"
          preserveAspectRatio="xMaxYMid slice"
          aria-hidden="true"
        >
          <g fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M-18 280 199 64C252 11 282 16 342 16H560 M8 282 214 77C266 25 284 33 344 33H560 M36 281 226 91C276 41 290 50 344 50H560 M62 282 239 105C286 58 294 67 346 67H560 M89 282 251 120C296 75 301 84 348 84H560 M116 282 264 135C304 95 311 101 350 101H560" />
            <path
              stroke="var(--overview-accent)"
              strokeWidth="2"
              d="M83 235 226 91C276 41 290 50 344 50h82"
            />
          </g>
        </svg>
        <div className="overview-copy">
          {eyebrow && <p className="overview-eyebrow">{eyebrow}</p>}
          <h1>{title}</h1>
          {intro && <p className="overview-intro">{intro}</p>}
          {scope && (
            <p className="overview-scope">
              <MapPin aria-hidden size={15} />
              {scope}
            </p>
          )}
          {actions}
        </div>
      </header>
    );
  }
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h1>
        {intro && <p className="mt-1 max-w-[70ch] text-ink-muted">{intro}</p>}
      </div>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
