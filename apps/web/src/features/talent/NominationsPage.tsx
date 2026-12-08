import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Field, Select } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';

/** Coach nominations, soonest review deadline first; overdue ones escalate (FR-TAL-02). */
export function NominationsPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState<'open' | ''>('open');
  const q = useQuery({
    queryKey: ['talent', 'nominations', status],
    queryFn: () => client.talent.nominations.list({ status: status || undefined }),
  });
  const ack = useMutation({
    mutationFn: (id: string) => client.talent.nominations.acknowledge(id),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('talent.nominations.acknowledged') });
      await qc.invalidateQueries({ queryKey: ['talent'] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const reviewer = can('talent.review') !== undefined;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('talent.nominations.title')} intro={t('talent.nominations.subtitle')} />
      <ResultBreakdown title={t('pageHighlights.byStage')} labels={q.data?.map((n) => t(`talent.nominations.status.${n.status}`))} />
      <div className="flex flex-wrap items-end gap-3" role="group" aria-label={t('common.filters')}>
        <Field label={t('talent.col.nominations')}>
          {({ id }) => (
            <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as 'open' | '')}>
              <option value="open">{t('talent.nominations.filter.open')}</option>
              <option value="">{t('talent.nominations.filter.all')}</option>
            </Select>
          )}
        </Field>
      </div>
      {q.isPending ? (
        <Skeleton className="h-48" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('talent.nominations.empty')}</EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {q.data.map((n) => (
            <li key={n.id}>
              <Card
                className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
                data-nomination={n.id}
              >
                <div className="min-w-0 flex-1">
                  <Link
                    to={`/talent/athletes/${n.athleteId}`}
                    className="font-semibold text-action underline-offset-2 hover:underline"
                  >
                    {pick(lang, n.nameEn, n.nameHi)}
                  </Link>
                  <span className="ms-2 text-xs text-ink-muted tabular">{n.humanId}</span>
                  <p className="text-sm text-ink">{n.reason}</p>
                  <p className="text-xs text-ink-muted">
                    {[
                      n.institutionName,
                      t('talent.nominations.by', { name: n.byName ?? '—' }),
                      fmtDate(n.createdAt),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <Badge tone={n.status === 'acknowledged' ? 'neutral' : 'action'}>
                    {t(`talent.nominations.status.${n.status}`)}
                  </Badge>
                  {n.status !== 'acknowledged' && (
                    <span
                      className={`text-xs tabular ${n.overdue ? 'font-semibold text-danger' : 'text-ink-muted'}`}
                    >
                      {n.overdue
                        ? t('talent.nominations.overdue')
                        : t('talent.nominations.due', { date: fmtDate(n.dueAt) })}
                    </span>
                  )}
                  {reviewer && n.status !== 'acknowledged' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={ack.isPending && ack.variables === n.id}
                      onClick={() => ack.mutate(n.id)}
                    >
                      {t('talent.nominations.acknowledge')}
                    </Button>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
