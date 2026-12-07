import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';

/** Termly athlete feedback, only as aggregates of at least the minimum number of answers (FR-COA-08). */
export function FeedbackTab({ coachId }: { coachId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['coaching', 'feedback', coachId],
    queryFn: () => client.coaching.surveys.results(coachId),
  });
  if (q.isPending) return <Skeleton className="h-48" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const { items, surveys, minResponses } = q.data;
  if (!surveys.length) return <EmptyState>{t('coaching.feedback.empty')}</EmptyState>;
  const text = new Map(items.map((i) => [i.code, pick(lang, i.textEn, i.textHi)]));
  return (
    <div className="flex flex-col gap-4">
      {surveys.map((s) => (
        <Card key={s.id} data-survey={s.id}>
          <CardHeader
            title={t('coaching.feedback.term', {
              term: s.term,
              from: fmtDate(s.opensOn),
              to: fmtDate(s.closesOn),
            })}
            description={t('coaching.feedback.answers', { n: s.n })}
          />
          <CardBody>
            {s.hidden ? (
              <p className="text-sm text-ink-muted">
                {t('coaching.feedback.hidden', { n: s.n, min: minResponses })}
              </p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">{t('coaching.feedback.distribution')}</caption>
                <thead>
                  <tr className="text-start text-xs text-ink-muted">
                    <th scope="col" className="py-1 text-start font-medium">
                      {t('coaching.feedback.title')}
                    </th>
                    <th scope="col" className="py-1 text-end font-medium">
                      {t('coaching.feedback.mean', { mean: '' }).trim()}
                    </th>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <th
                        key={n}
                        scope="col"
                        className="w-10 py-1 text-end font-medium"
                        title={t(`coaching.survey.scale.${n}`)}
                      >
                        {n}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.items.map((i) => (
                    <tr key={i.code} className="border-t border-line">
                      <th scope="row" className="py-2 pe-2 text-start font-normal">
                        {text.get(i.code) ?? i.code}
                      </th>
                      <td className="py-2 text-end font-semibold tabular">
                        {t('coaching.feedback.mean', {
                          mean: (Math.round(i.mean * 10) / 10).toLocaleString('en-IN'),
                        })}
                      </td>
                      {i.distribution.map((c, k) => (
                        <td key={k} className="py-2 text-end text-ink-muted tabular">
                          {c}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardBody>
        </Card>
      ))}
      <p className="text-xs text-ink-muted">{t('coaching.feedback.distribution')}</p>
    </div>
  );
}
