import { useQuery } from '@tanstack/react-query';
import { Navigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { parseHumanId, parseQrPayload } from '@khel/core';
import { ApiError } from '@khel/api-client';
import { useSession } from '../../lib/session';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';

export default function CardJourneyPage() {
  const { payload = '' } = useParams();
  const { client, me, can } = useSession();
  const { t } = useTranslation();
  const kind = parseHumanId(parseQrPayload(payload)?.humanId ?? '')?.kind;
  const api = kind === 'athlete' ? client.registry.athletes : client.registry.coaches;
  const allowed =
    (kind === 'athlete' || kind === 'coach') && !!can(kind === 'athlete' ? 'athletes.view' : 'coaches.view');
  const record = useQuery({
    queryKey: ['card-journey', me?.user.id, me?.position.id, payload],
    queryFn: () => api.byQr(payload),
    enabled: allowed,
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  if (!allowed || (record.error instanceof ApiError && [403, 404].includes(record.error.status)))
    return <EmptyState>{t('journey.unavailable')}</EmptyState>;
  if (record.isError) return <ErrorState error={record.error} onRetry={() => void record.refetch()} />;
  if (record.isPending) return <Skeleton className="h-48" />;
  return (
    <Navigate
      replace
      to={'/' + (kind === 'athlete' ? 'athletes' : 'coaches') + '/' + record.data.id + '?tab=journey'}
    />
  );
}
