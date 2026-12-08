import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { CircleAlert, Inbox, Lock } from 'lucide-react';
import { ApiError } from '@khel/api-client';
import { cn } from '../../lib/cn';
import { Button } from './Button';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('skeleton rounded-[var(--radius-input)]', className)} />
  );
}

function StateFrame({
  icon,
  title,
  children,
  action,
  className,
}: {
  icon: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('page-enter flex flex-col items-center px-6 py-12 text-center', className)}>
      {/* Icon on concentric lanes: the running-track motif, drawn in hairlines. */}
      <div className="relative mb-7 flex size-12 items-center justify-center rounded-2xl border border-line bg-surface text-ink-muted shadow-lift">
        <span aria-hidden className="absolute -inset-2.5 rounded-[22px] border border-line opacity-70" />
        <span aria-hidden className="absolute -inset-5 rounded-[30px] border border-line opacity-40" />
        {icon}
      </div>
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      {children && <div className="mt-1 max-w-md text-sm text-ink-muted">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Empty screens invite the next action. */
export function EmptyState({
  title,
  children,
  action,
  className,
}: {
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <StateFrame
      icon={<Inbox aria-hidden className="size-5" />}
      title={title ?? t('states.emptyTitle')}
      action={action}
      className={className}
    >
      {children}
    </StateFrame>
  );
}

export function ErrorState({
  error,
  onRetry,
  className,
}: {
  error?: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const errorId = error instanceof ApiError ? error.problem?.errorId : undefined;
  const detail = error instanceof ApiError ? error.problem?.detail : undefined;
  return (
    <StateFrame
      icon={<CircleAlert aria-hidden className="size-5" />}
      title={t('states.errorTitle')}
      className={className}
      action={
        onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            {t('common.retry')}
          </Button>
        )
      }
    >
      <p>{detail ?? t('states.errorBody')}</p>
      {errorId && (
        <p className="mt-2 text-xs text-ink-subtle tabular">{t('common.errorId', { id: errorId })}</p>
      )}
    </StateFrame>
  );
}

export function NoPermission({ role }: { role?: string }) {
  const { t } = useTranslation();
  return (
    <StateFrame
      icon={<Lock aria-hidden className="size-5" />}
      title={t('states.noPermissionTitle')}
      action={
        <Link className="text-sm font-medium text-action hover:underline" to="/">
          {t('states.goHome')}
        </Link>
      }
    >
      {t('common.noPermission', { role: role ?? t('roles.institution_head') })}
    </StateFrame>
  );
}
