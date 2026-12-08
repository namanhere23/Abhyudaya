import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import type { CompetitionStatus } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField } from '../registry/form';
import { PageHeader, pick, useLang, useLookups } from '../registry/shared';
import { CompetitionDialog } from './CompetitionDialog';
import { CompetitionStatusBadge } from './shared';

const STATUSES: CompetitionStatus[] = ['approved', 'proposed', 'rejected'];

/** The competition calendar (FR-CMP-01), with proposals for those who may decide them. */
export function CompetitionsPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const lookups = useLookups();
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') ?? '') as CompetitionStatus | '';
  const sportId = params.get('sport') ?? '';
  const [adding, setAdding] = useState(false);
  const q = useQuery({
    queryKey: ['competitions', 'list', status, sportId],
    queryFn: () => client.competitions.list({ status: status || undefined, sportId: sportId || undefined }),
  });
  const set = (key: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(key, v);
    else next.delete(key);
    setParams(next);
  };
  const approver = can('competitions.approve') !== undefined;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('competition.title')}
        intro={t('competition.intro')}
        actions={
          can('competitions.manage') !== undefined && (
            <Button onClick={() => setAdding(true)}>
              {approver ? t('competition.add') : t('competition.propose')}
            </Button>
          )
        }
      />
      <ResultBreakdown title={t('pageHighlights.byLevel')} labels={q.data?.map((c) => t(`competition.level.${c.level}`))} />
      <div className="flex flex-wrap gap-3" role="group" aria-label={t('common.filters')}>
        <SelectField
          className="w-48"
          label={t('competition.filters.status')}
          value={status}
          placeholder={t('competition.filters.allStatuses')}
          onChange={(v) => set('status', v)}
          options={STATUSES.map((s) => ({ value: s, label: t(`competition.status.${s}`) }))}
        />
        <SelectField
          className="w-56"
          label={t('competition.filters.sport')}
          value={sportId}
          placeholder={t('competition.filters.allSports')}
          onChange={(v) => set('sport', v)}
          options={(lookups.data?.sports ?? []).map((s) => ({
            value: s.id,
            label: pick(lang, s.name, s.nameHi),
          }))}
        />
      </div>
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('competition.empty')}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
          <table className="w-full text-sm">
            <thead className="bg-sunken text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('competition.cols.dates')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('competition.cols.name')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('competition.cols.level')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('competition.cols.sport')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('competition.cols.results')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('competition.cols.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.map((c) => (
                <tr key={c.id} className="hover:bg-sunken">
                  <td className="px-3 py-2 whitespace-nowrap tabular">
                    {c.startOn === c.endOn
                      ? fmtDate(c.startOn)
                      : `${fmtDate(c.startOn)} – ${fmtDate(c.endOn)}`}
                  </td>
                  <td className="px-3 py-2">
                    <Link className="font-medium underline" to={`/competitions/${c.id}`}>
                      {pick(lang, c.name, c.nameHi)}
                    </Link>
                    {(c.venue || c.districtName) && (
                      <span className="block text-xs text-ink-muted">{c.venue ?? c.districtName}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">{t(`competition.level.${c.level}`)}</td>
                  <td className="px-3 py-2">{pick(lang, c.sportName, c.sportNameHi)}</td>
                  <td className="px-3 py-2 text-end tabular">{fmtNumber(c.results)}</td>
                  <td className="px-3 py-2">
                    <CompetitionStatusBadge status={c.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <CompetitionDialog approver={approver} onClose={() => setAdding(false)} />}
    </div>
  );
}
