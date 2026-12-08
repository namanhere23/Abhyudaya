import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { ApiError, type GamSubject } from '@khel/api-client';
import { Breadcrumbs } from '../../components/ui/misc';
import { Tabs } from '../../components/ui/Tabs';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';
import { BadgeCabinet } from './BadgeCabinet';
import { Insights } from './Insights';
import { Leaderboards } from './Leaderboards';
import { LevelCard } from './LevelCard';
import { RecordsTimeline, StreaksCard } from './ProgressPanels';

/** "Achievements" for the signed-in user: their own hub if they are an athlete or coach, and the boards. */
export function AchievementsPage() {
  const { t } = useTranslation();
  const { client, me: session } = useSession();
  const me = useQuery({
    queryKey: ['gamification', 'me'],
    queryFn: () => client.gamification.me(),
    retry: false,
  });
  const athlete = session?.position.scopeLevel === 'self';
  if (me.isPending) return <Skeleton className="h-96" />;
  const notSubject = me.isError && me.error instanceof ApiError && me.error.status === 404;
  if (me.isError && !notSubject) return <ErrorState error={me.error} onRetry={() => void me.refetch()} />;
  const subject = me.data;
  const items = [
    ...(subject
      ? [
          {
            value: 'mine',
            label: t('gamification.tabs.mine'),
            content: <Hub type={subject.subjectType} id={subject.subjectId} own />,
          },
        ]
      : []),
    { value: 'boards', label: t('gamification.tabs.boards'), content: <Leaderboards athlete={athlete} /> },
    ...(subject?.subjectType === 'athlete'
      ? [
          {
            value: 'records',
            label: t('gamification.tabs.records'),
            content: <Insights athleteId={subject.subjectId} />,
          },
        ]
      : []),
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('gamification.title')} intro={t('gamification.intro')} />
      <Tabs label={t('gamification.title')} items={items} />
    </div>
  );
}

/** An athlete's achievements for staff in scope (from the athlete profile). */
export function AthleteAchievementsPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const a = useQuery({
    queryKey: ['registry', 'athlete', id],
    queryFn: () => client.registry.athletes.get(id),
  });
  const name = a.data ? pick(lang, a.data.nameEn, a.data.nameHi) : '';
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs
        items={[
          { label: t('nav.athletes'), to: '/athletes' },
          { label: a.data?.humanId ?? '…', to: `/athletes/${id}` },
          { label: t('gamification.title') },
        ]}
      />
      <PageHeader title={t('gamification.athleteTitle', { name })} />
      <Hub type="athlete" id={id} own={false} />
      <Insights athleteId={id} />
    </div>
  );
}

/** A coach's achievements for officials in scope. */
export function CoachAchievementsPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const c = useQuery({ queryKey: ['registry', 'coach', id], queryFn: () => client.registry.coaches.get(id) });
  const name = c.data ? pick(lang, c.data.nameEn, c.data.nameHi) : '';
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs
        items={[
          { label: t('nav.coaches'), to: '/coaches' },
          { label: c.data?.humanId ?? '…', to: `/coaches/${id}` },
          { label: t('gamification.title') },
        ]}
      />
      <PageHeader title={t('gamification.coachTitle', { name })} />
      <Hub type="coach" id={id} own={false} />
    </div>
  );
}

function Hub({ type, id, own }: { type: GamSubject; id: string; own: boolean }) {
  const { client } = useSession();
  const p = useQuery({
    queryKey: ['gamification', 'profile', type, id],
    queryFn: () => client.gamification.profile(type, id),
  });
  if (p.isPending) return <Skeleton className="h-96" />;
  if (p.isError) return <ErrorState error={p.error} onRetry={() => void p.refetch()} />;
  return (
    <div className="flex flex-col gap-4">
      <LevelCard p={p.data} />
      <BadgeCabinet p={p.data} own={own} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <StreaksCard p={p.data} />
        {type === 'athlete' && <RecordsTimeline p={p.data} />}
      </div>
    </div>
  );
}
