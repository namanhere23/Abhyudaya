import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import type { ApprovalStatus } from '@khel/api-client';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField } from '../registry/form';
import { PageHeader } from '../registry/shared';
import { ApprovalBadge, useCodeLabel } from './shared';

const APPROVALS: ApprovalStatus[] = ['pending', 'approved', 'rejected', 'not_required'];

/** Sessions in scope, newest first; the approval filter is the head's queue of late entries. */
export function SessionsPage() {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const label = useCodeLabel();
  const [params, setParams] = useSearchParams();
  const approval = (params.get('approval') ?? '') as ApprovalStatus | '';
  const q = useQuery({
    queryKey: ['training', 'sessions', approval],
    queryFn: () => client.training.sessions.list({ approval: approval || undefined, limit: 100 }),
  });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('training.sessions.title')}
        intro={t('training.sessions.intro')}
        actions={
          can('training.record') !== undefined && (
            <Link
              to="/training/sessions/new"
              className="inline-flex h-10 items-center rounded-[var(--radius-input)] bg-action px-4 text-sm font-medium text-action-ink hover:bg-action-hover"
            >
              {t('training.sessions.new')}
            </Link>
          )
        }
      />
      <ResultBreakdown title={t('pageHighlights.byApproval')} labels={q.data?.map((s) => t(`training.approval.status.${s.approvalStatus}`))} />
      <SelectField
        className="max-w-xs"
        label={t('training.approval.label')}
        value={approval}
        placeholder={t('common.all')}
        onChange={(v) => setParams(v ? { approval: v } : {})}
        options={APPROVALS.map((a) => ({ value: a, label: t(`training.approval.status.${a}`) }))}
      />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('training.sessions.empty')}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
          <table className="w-full text-sm">
            <thead className="bg-sunken text-start text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('training.sessions.date')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('training.sessions.squad')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('training.sessions.types')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('training.sessions.minutes')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('training.sessions.loadHint')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('training.sessions.present')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('training.approval.label')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.map((s) => (
                <tr key={s.id} className="hover:bg-sunken">
                  <td className="px-3 py-2 whitespace-nowrap tabular">
                    <Link className="font-medium underline" to={`/training/sessions/${s.id}`}>
                      {fmtDate(s.sessionDate)}
                    </Link>
                    {s.startTime && <span className="text-ink-muted"> {s.startTime}</span>}
                  </td>
                  <td className="px-3 py-2">
                    {s.squadName}
                    <span className="block text-xs text-ink-muted">{s.institutionName}</span>
                  </td>
                  <td className="px-3 py-2">{s.typeTags.map((c) => label('session_type', c)).join(', ')}</td>
                  <td className="px-3 py-2 text-end tabular">{s.actualMinutes}</td>
                  <td className="px-3 py-2 text-end tabular">{fmtNumber(s.load)}</td>
                  <td className="px-3 py-2 text-end tabular">
                    {t('training.sessions.marked', { present: s.present, marked: s.marked })}
                  </td>
                  <td className="px-3 py-2">
                    <ApprovalBadge status={s.approvalStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
