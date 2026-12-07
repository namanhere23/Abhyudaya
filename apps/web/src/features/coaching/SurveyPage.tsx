import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { MySurveys } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';

/** The athlete's anonymous termly feedback on their coach: fixed items, a 1–5 scale, no free text. */
export function SurveyPage() {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['coaching', 'surveys', 'mine'],
    queryFn: () => client.coaching.surveys.mine(),
  });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('coaching.survey.title')} intro={t('coaching.survey.intro')} />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.surveys.length ? (
        <EmptyState>{t('coaching.survey.empty')}</EmptyState>
      ) : (
        q.data.surveys.map((s) => <SurveyForm key={s.id} survey={s} items={q.data.items} />)
      )}
      <p className="text-sm text-ink-muted">{t('coaching.survey.concern')}</p>
    </div>
  );
}

function SurveyForm({ survey, items }: { survey: MySurveys['surveys'][number]; items: MySurveys['items'] }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [scores, setScores] = useState<Record<string, number>>({});
  const complete = items.every((i) => scores[i.code]);
  const send = useMutation({
    mutationFn: () => client.coaching.surveys.respond(survey.id, { scores }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('coaching.survey.sent') });
      await qc.invalidateQueries({ queryKey: ['coaching', 'surveys', 'mine'] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  return (
    <Card data-survey={survey.id}>
      <CardHeader
        title={t('coaching.survey.coach', { name: pick(lang, survey.coachNameEn, survey.coachNameHi) })}
        description={`${survey.term} · ${t('coaching.survey.closes', { date: fmtDate(survey.closesOn) })}`}
      />
      <CardBody>
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (complete) send.mutate();
          }}
        >
          {items.map((item) => (
            <fieldset key={item.code} className="flex flex-col gap-2">
              <legend className="mb-1 font-medium">{pick(lang, item.textEn, item.textHi)}</legend>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <label
                    key={n}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-input)] border border-line px-3 py-2 text-sm has-[:checked]:border-action has-[:checked]:bg-action/10"
                  >
                    <input
                      type="radio"
                      name={`${survey.id}:${item.code}`}
                      value={n}
                      checked={scores[item.code] === n}
                      onChange={() => setScores((s) => ({ ...s, [item.code]: n }))}
                    />
                    {t(`coaching.survey.scale.${n}`)}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          {!complete && <p className="text-sm text-ink-muted">{t('coaching.survey.answerAll')}</p>}
          <div>
            <Button type="submit" disabled={!complete} loading={send.isPending}>
              {t('coaching.survey.submit')}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
