import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { Breadcrumbs } from '../../components/ui/misc';
import { Tabs } from '../../components/ui/Tabs';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';
import { DashboardTab } from './DashboardTab';
import { FeedbackTab } from './FeedbackTab';
import { PlansTab } from './PlansTab';
import { ReviewTab } from './ReviewTab';

/** A coach's development page for officials in scope (FR-COA-01 to 08). */
export function CoachDevelopmentPage() {
  const { id = '' } = useParams();
  return <CoachDevelopment coachId={id} own={false} />;
}

/** "My development" for the signed-in coach. */
export function MyDevelopmentPage() {
  const { client } = useSession();
  const me = useQuery({ queryKey: ['coaching', 'me'], queryFn: () => client.coaching.me() });
  if (me.isPending) return <Skeleton className="h-96" />;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => void me.refetch()} />;
  return <CoachDevelopment coachId={me.data.coachId} own />;
}

function CoachDevelopment({ coachId, own }: { coachId: string; own: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const coach = useQuery({
    queryKey: ['registry', 'coach', coachId],
    queryFn: () => client.registry.coaches.get(coachId),
  });
  if (coach.isPending) return <Skeleton className="h-96" />;
  if (coach.isError) return <ErrorState error={coach.error} onRetry={() => void coach.refetch()} />;
  const c = coach.data;
  const name = pick(lang, c.nameEn, c.nameHi);
  return (
    <div className="flex flex-col gap-5">
      {!own && (
        <Breadcrumbs
          items={[
            { label: t('nav.coaches'), to: '/coaches' },
            { label: c.humanId, to: `/coaches/${c.id}` },
            { label: t('coaching.title') },
          ]}
        />
      )}
      <PageHeader
        title={own ? t('coaching.my') : `${t('coaching.title')}: ${name}`}
        intro={`${c.humanId} · ${pick(lang, c.institutionName, c.institutionNameHi)}`}
      />
      <Tabs
        label={t('coaching.title')}
        defaultValue="review"
        items={[
          { value: 'review', label: t('coaching.tabs.review'), content: <ReviewTab coachId={coachId} /> },
          {
            value: 'dashboard',
            label: t('coaching.tabs.dashboard'),
            content: <DashboardTab coachId={coachId} />,
          },
          {
            value: 'plans',
            label: t('coaching.tabs.plans'),
            content: <PlansTab coachId={coachId} own={own} />,
          },
          {
            value: 'feedback',
            label: t('coaching.tabs.feedback'),
            content: <FeedbackTab coachId={coachId} />,
          },
        ]}
      />
    </div>
  );
}
