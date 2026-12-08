import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Activity, ClipboardCheck, HeartPulse } from 'lucide-react';
import type { TodayView } from '@khel/api-client';

import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader } from '../registry/shared';
import { TodaySchedule } from './TodaySchedule';

/** Today (PRD §10.1): each squad's timetabled slots, what is logged, and follow-ups waiting. */
export function TodayPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const q = useQuery({ queryKey: ['training', 'today'], queryFn: () => client.training.today() });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const today = q.data;
  const record = can('training.record') !== undefined;
  return (
    <div className="flex flex-col gap-5">
      {embedded ? (
        <h2 className={today.squads.length ? 'sr-only' : 'text-lg font-semibold'}>
          {t('training.today.title')}
        </h2>
      ) : (
        <PageHeader
          title={t('training.today.title')}
          intro={t('training.today.intro', { date: fmtDate(today.date) })}
        />
      )}
      {today.squads.length ? (
        <TodaySchedule today={today} record={record} />
      ) : (
        <EmptyState>{t('training.today.noSquads')}</EmptyState>
      )}
      <Tasks tasks={today.tasks} />
    </div>
  );
}

function Tasks({ tasks }: { tasks: TodayView['tasks'] }) {
  const { t } = useTranslation();
  const items = [
    {
      n: tasks.pendingApprovals,
      key: 'pendingApprovals',
      to: '/training?approval=pending',
      Icon: ClipboardCheck,
    },
    { n: tasks.openInjuries, key: 'openInjuries', to: '/training/injuries', Icon: Activity },
    { n: tasks.wellnessFlags, key: 'wellnessFlags', to: '/training/wellness', Icon: HeartPulse },
  ].filter((x) => x.n > 0);
  return (
    <section aria-labelledby="tasks-title">
      <h2 id="tasks-title" className="sr-only">
        {t('training.today.tasks')}
      </h2>
      {items.length ? (
        <ul className="flex flex-wrap gap-2">
          {items.map(({ n, key, to, Icon }) => (
            <li key={key}>
              <Link
                to={to}
                className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-input)] border border-line-strong bg-surface px-3 text-sm font-medium hover:bg-sunken"
              >
                <Icon aria-hidden className="size-4 text-insight" />
                {t(`training.today.${key}`, { count: n })}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">{t('training.today.allClear')}</p>
      )}
    </section>
  );
}
