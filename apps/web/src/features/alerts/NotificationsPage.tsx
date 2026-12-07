import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { NotificationPreferences } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Switch } from '../../components/ui/fields';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { cn } from '../../lib/cn';
import { relativeTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, useLang } from '../registry/shared';

/** The in-app inbox list, used by the page and the top-bar bell. */
export function NotificationList({ limit, compact }: { limit?: number; compact?: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['alerts', 'notifications', limit ?? 50],
    queryFn: () => client.notifications.list({ limit: limit ?? 50 }),
  });
  const read = useMutation({
    mutationFn: (id: string | null) => (id ? client.notifications.read(id) : client.notifications.readAll()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts', 'notifications'] }),
  });
  if (q.isPending) return <Skeleton className="h-32" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const { items, unread } = q.data;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">{t('alerts.notifications.unread', { count: unread })}</p>
        {unread > 0 && (
          <Button
            size="sm"
            variant="ghost"
            loading={read.isPending && read.variables === null}
            onClick={() => read.mutate(null)}
          >
            {t('alerts.notifications.markAllRead')}
          </Button>
        )}
      </div>
      {!items.length ? (
        <EmptyState className={compact ? 'py-6' : undefined}>{t('alerts.notifications.empty')}</EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((n) => {
            const body = (
              <>
                <span className={cn('block text-sm', n.readAt ? 'text-ink' : 'font-semibold text-ink')}>
                  {!n.readAt && (
                    <span className="sr-only">{t('alerts.notifications.unread', { count: 1 })}: </span>
                  )}
                  {n.title}
                </span>
                {!compact && <span className="block text-sm text-ink-muted">{n.body}</span>}
                <span className="block text-xs text-ink-muted">{relativeTime(n.createdAt, lang)}</span>
              </>
            );
            return (
              <li key={n.id} className="py-2">
                {n.link ? (
                  <Link
                    to={n.link}
                    className="block hover:underline"
                    onClick={() => !n.readAt && read.mutate(n.id)}
                  >
                    {body}
                  </Link>
                ) : (
                  body
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Notifications with channel preferences (FR-ALR-06). */
export function NotificationsPage() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('alerts.notifications.title')} intro={t('alerts.notifications.intro')} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardBody>
            <NotificationList />
          </CardBody>
        </Card>
        <Preferences />
      </div>
    </div>
  );
}

function Preferences() {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: ['alerts', 'preferences'],
    queryFn: () => client.notifications.preferences(),
  });
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  useEffect(() => {
    if (q.data) setPrefs(q.data);
  }, [q.data]);
  const save = useMutation({
    mutationFn: (p: NotificationPreferences) => client.notifications.setPreferences(p),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('alerts.notifications.saved') });
      await qc.invalidateQueries({ queryKey: ['alerts', 'preferences'] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  return (
    <Card className="self-start">
      <CardHeader title={t('alerts.notifications.preferences')} />
      <CardBody className="flex flex-col gap-3">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : !prefs ? (
          <Skeleton className="h-32" />
        ) : (
          <>
            {(['push', 'sms', 'whatsapp', 'digest'] as const).map((k) => (
              <Switch
                key={k}
                label={t(`alerts.notifications.${k}`)}
                checked={prefs[k]}
                onCheckedChange={(v) => setPrefs({ ...prefs, [k]: v })}
              />
            ))}
            <div>
              <Button loading={save.isPending} onClick={() => save.mutate(prefs)}>
                {t('common.save')}
              </Button>
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
