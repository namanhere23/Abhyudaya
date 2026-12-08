import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';

/** Admin: recent analytics runs, and starting one (optionally refitting the norms). */
export function AnalyticsRunsPage() {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: ['analytics', 'runs'],
    queryFn: () => client.analytics.runs(),
    refetchInterval: (query) =>
      query.state.data?.some((entry) => entry.status === 'running') ? 2_000 : false,
  });
  const run = useMutation({
    mutationFn: (refitNorms: boolean) => client.analytics.run({ refitNorms }),
    onSuccess: async () => {
      toast({ message: t('analytics.admin.started'), tone: 'success' });
      await qc.invalidateQueries({ queryKey: ['analytics', 'runs'] });
    },
    onError: () => qc.invalidateQueries({ queryKey: ['analytics', 'runs'] }),
  });
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{t('analytics.admin.title')}</h1>
      <Card>
        <CardHeader
          title={t('analytics.admin.title')}
          description={t('analytics.admin.intro')}
          actions={
            <>
              <Button
                variant="secondary"
                disabled={run.isPending}
                loading={run.isPending && run.variables === true}
                onClick={() => run.mutate(true)}
              >
                {t('analytics.admin.refit')}
              </Button>
              <Button
                disabled={run.isPending}
                loading={run.isPending && run.variables === false}
                onClick={() => run.mutate(false)}
              >
                {t('analytics.admin.runNow')}
              </Button>
            </>
          }
        />
        <CardBody>
          {run.isError && <ErrorState error={run.error} />}
          {q.isPending ? (
            <Skeleton className="h-40" />
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : !q.data.length ? (
            <EmptyState>{t('analytics.admin.empty')}</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-ink-muted">
                  <tr>
                    <th className="px-2 py-2 text-start font-medium">{t('analytics.admin.startedAt')}</th>
                    <th className="px-2 py-2 text-start font-medium">{t('analytics.admin.kind')}</th>
                    <th className="px-2 py-2 text-start font-medium">{t('analytics.admin.status')}</th>
                    <th className="px-2 py-2 text-end font-medium">{t('analytics.admin.athletes')}</th>
                    <th className="px-2 py-2 text-start font-medium">{t('analytics.admin.finishedAt')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {q.data.map((r) => (
                    <tr key={r.id} data-run-id={r.id}>
                      <td className="px-2 py-2 tabular">{fmtDateTime(r.startedAt)}</td>
                      <td className="px-2 py-2">{r.kind}</td>
                      <td className="px-2 py-2" title={r.error ?? undefined}>
                        {t(`analytics.admin.statusValues.${r.status}`)}
                      </td>
                      <td className="px-2 py-2 text-end tabular">{String(r.stats.athletes ?? '—')}</td>
                      <td className="px-2 py-2 tabular">{fmtDateTime(r.finishedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
