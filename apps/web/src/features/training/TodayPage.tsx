import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Activity, ClipboardCheck, HeartPulse } from 'lucide-react';
import type { TodayView } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader } from '../registry/shared';
import { ApprovalBadge } from './shared';

const linkBtn = 'inline-flex h-10 items-center rounded-[var(--radius-input)] px-4 text-sm font-medium';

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
        <header>
          <h2 className="text-lg font-semibold">{t('training.today.title')}</h2>
          <p className="mt-1 text-sm text-ink-muted">
            {t('training.today.intro', { date: fmtDate(today.date) })}
          </p>
        </header>
      ) : (
        <PageHeader
          title={t('training.today.title')}
          intro={t('training.today.intro', { date: fmtDate(today.date) })}
        />
      )}
      <Tasks tasks={today.tasks} />
      {today.squads.length === 0 ? (
        <EmptyState>{t('training.today.noSquads')}</EmptyState>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {today.squads.map((q) => (
            <SquadCard key={q.id} squad={q} date={today.date} record={record} />
          ))}
        </div>
      )}
    </div>
  );
}

function SquadCard({
  squad,
  date,
  record,
}: {
  squad: TodayView['squads'][number];
  date: string;
  record: boolean;
}) {
  const { t } = useTranslation();
  const logged = squad.sessions;
  const slots = squad.scheduled.filter((s) => !logged.some((x) => x.startTime === s.start));
  return (
    <Card>
      <CardHeader
        title={
          <Link to={`/training/squads/${squad.id}`} className="underline-offset-2 hover:underline">
            {squad.name}
          </Link>
        }
        description={`${squad.institutionName} · ${t('training.today.athletes', { count: squad.athleteCount })}`}
      />
      <CardBody className="flex flex-col gap-3">
        {logged.map((s) => (
          <div
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2"
          >
            <div>
              <p className="font-medium tabular">
                {t('training.today.slot', { time: s.startTime ?? '—', minutes: s.actualMinutes })}
              </p>
              <p className="text-sm text-ink-muted tabular">
                {t('training.today.logged', { present: s.present, marked: s.marked })}
              </p>
            </div>
            <span className="flex items-center gap-2">
              <ApprovalBadge status={s.approvalStatus} />
              <Link
                to={`/training/sessions/${s.id}`}
                className={`${linkBtn} border border-line-strong hover:bg-sunken`}
              >
                {t('training.today.openSession')}
              </Link>
            </span>
          </div>
        ))}
        {slots.map((s) => (
          <div key={s.start} className="flex flex-wrap items-center justify-between gap-2">
            <p className="tabular">{t('training.today.slot', { time: s.start, minutes: s.minutes })}</p>
            {record && (
              <Link
                to={`/training/sessions/new?squad=${squad.id}&date=${date}&start=${s.start}&minutes=${s.minutes}`}
                className={`${linkBtn} bg-action text-action-ink hover:bg-action-hover`}
              >
                {t('training.today.logSession')}
              </Link>
            )}
          </div>
        ))}
        {!logged.length && !slots.length && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-ink-muted">{t('training.today.notScheduled')}</p>
            {record && (
              <Link
                to={`/training/sessions/new?squad=${squad.id}&date=${date}`}
                className={`${linkBtn} border border-line-strong hover:bg-sunken`}
              >
                {t('training.today.logSession')}
              </Link>
            )}
          </div>
        )}
      </CardBody>
    </Card>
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
