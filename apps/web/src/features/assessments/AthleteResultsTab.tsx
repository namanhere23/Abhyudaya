import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { cn } from '../../lib/cn';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { VerificationBadge } from './shared';

/** The athlete's test results, newest first; corrected values stay visible, struck through. */
export function AthleteResultsTab({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['assessment', 'athlete-results', athleteId],
    queryFn: () => client.assessment.results.forAthlete(athleteId),
  });
  if (q.isPending) return <Skeleton className="h-48" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data.length) return <EmptyState>{t('assessment.results.empty')}</EmptyState>;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-ink-muted">{t('assessment.results.history')}</p>
      <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
        <table className="w-full text-sm">
          <thead className="bg-sunken text-xs text-ink-muted">
            <tr>
              <th className="px-3 py-2 text-start font-medium">{t('assessment.results.date')}</th>
              <th className="px-3 py-2 text-start font-medium">{t('assessment.station.test')}</th>
              <th className="px-3 py-2 text-end font-medium">{t('assessment.results.value')}</th>
              <th className="px-3 py-2 text-start font-medium">{t('assessment.station.method')}</th>
              <th className="px-3 py-2 text-start font-medium">{t('assessment.events.status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {q.data.map((r) => (
              <tr key={r.id} className={cn(r.superseded && 'text-ink-muted')}>
                <td className="px-3 py-2 tabular">{fmtDate(r.measuredOn)}</td>
                <td className="px-3 py-2">{pick(lang, r.testName, r.testNameHi)}</td>
                <td className={cn('px-3 py-2 text-end tabular', r.superseded && 'line-through')}>
                  {r.value === null
                    ? t(`assessment.station.resultStatus.${r.status}`)
                    : `${r.value} ${r.unit}`}
                </td>
                <td className="px-3 py-2">{t(`assessment.method.${r.method}`)}</td>
                <td className="px-3 py-2">
                  {r.superseded ? (
                    t('assessment.results.corrected')
                  ) : r.exceptional ? (
                    <VerificationBadge state={r.verification} />
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
