import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { NodeLevel } from '@khel/api-client';
import { useSession } from '../../lib/session';
import { PageHeader } from '../registry/shared';
import { DashboardView, SavedViews } from './DashboardView';

const LEVELS: NodeLevel[] = ['state', 'division', 'district', 'institution', 'squad'];

/** /dashboard?level=&id=&period= — opens the user's default saved view when no node is given. */
export function DashboardPage() {
  const { t } = useTranslation();
  const { client } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const rawLevel = params.get('level');
  const level = LEVELS.includes(rawLevel as NodeLevel) ? (rawLevel as NodeLevel) : undefined;
  const id = params.get('id') ?? undefined;
  const period = params.get('period') ?? undefined;
  const bare = !level && !id && !period;
  const views = useQuery({
    queryKey: ['dashboards', 'views'],
    queryFn: () => client.dashboards.savedViews.list(),
  });
  const preferred = bare
    ? views.data?.find((v) => v.isDefault && v.path.startsWith('/dashboard?'))
    : undefined;
  useEffect(() => {
    if (preferred) void navigate(preferred.path, { replace: true });
  }, [preferred, navigate]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader variant="overview" title={t('dash.title')} />
      {bare && (views.isPending || preferred) ? null : <DashboardView target={{ level, id, period }} />}
      <SavedViews />
    </div>
  );
}
