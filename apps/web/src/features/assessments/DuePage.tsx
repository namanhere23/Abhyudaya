import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import type { DueState } from '@khel/api-client';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField } from '../registry/form';
import { PageHeader, pick, useLang } from '../registry/shared';

const FILTERS: (DueState | 'alert')[] = ['alert', 'overdue', 'due', 'never', 'not_due'];

/** Athletes due or overdue for the core battery (FR-ASM-01), with the alert threshold from the alert rule. */
export function DuePage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const [params, setParams] = useSearchParams();
  const state = (params.get('state') ?? '') as DueState | 'alert' | '';
  const q = useQuery({
    queryKey: ['assessment', 'due', state],
    queryFn: () => client.assessment.due({ state: state || undefined }),
  });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('assessment.due.title')}
        intro={
          q.data
            ? t('assessment.due.intro', {
                min: q.data.interval.min,
                max: q.data.interval.max,
                alert: q.data.alertDays ?? '—',
              })
            : undefined
        }
      />
      {q.data && (
        <ul className="flex flex-wrap gap-2" aria-label={t('assessment.due.attention')}>
          {FILTERS.filter((f) => f !== 'not_due').map((f) => (
            <li key={f}>
              <button
                type="button"
                onClick={() => setParams(state === f ? {} : { state: f })}
                aria-pressed={state === f}
                className="rounded-full border border-line px-3 py-1 text-sm hover:bg-sunken aria-pressed:border-action aria-pressed:bg-action-soft"
              >
                {t(`assessment.due.state.${f}`)}{' '}
                <span className="font-semibold tabular">{fmtNumber(q.data.counts[f])}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <SelectField
        className="max-w-xs"
        label={t('assessment.due.show')}
        value={state}
        placeholder={t('assessment.due.attention')}
        onChange={(v) => setParams(v ? { state: v } : {})}
        options={FILTERS.map((f) => ({ value: f, label: t(`assessment.due.state.${f}`) }))}
      />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.athletes.length ? (
        <EmptyState>{t('assessment.due.empty')}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
          <table className="w-full text-sm">
            <thead className="bg-sunken text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.station.queue')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.due.last')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.due.dueFrom')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.events.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.athletes.map((a) => (
                <tr key={a.id}>
                  <td className="px-3 py-2">
                    <Link className="font-medium underline" to={`/athletes/${a.id}`}>
                      {pick(lang, a.nameEn, a.nameHi)}
                    </Link>
                    <span className="block text-xs text-ink-muted">
                      {a.humanId}, {a.institutionName}
                    </span>
                  </td>
                  <td className="px-3 py-2 tabular">
                    {fmtDate(a.lastAssessedOn)}
                    {a.daysSince !== null && (
                      <span className="block text-xs text-ink-muted">
                        {t('assessment.due.daysAgo', { count: a.daysSince })}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 tabular">{fmtDate(a.dueFrom)}</td>
                  <td className="px-3 py-2">
                    <Badge className={a.alert ? 'border-danger text-danger' : undefined}>
                      {t(`assessment.due.state.${a.alert ? 'alert' : a.state}`)}
                    </Badge>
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
