import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { CircleAlert, Inbox, Lock } from 'lucide-react';
import { ApiError } from '@khel/api-client';
import { cn } from '../../lib/cn';
import { Button } from './Button';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('animate-pulse rounded-[var(--radius-input)] bg-sunken', className)} />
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
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      <div className="mb-3 flex size-11 items-center justify-center rounded-full bg-sunken text-ink-muted">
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
