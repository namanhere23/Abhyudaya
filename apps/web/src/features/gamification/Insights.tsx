import { useQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { GamInsights, RecordGap } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { fmtValue } from './shared';

type Test = GamInsights['tests'][number];

/** One record line: held, matched, or the distance still to go. */
export function recordLine(t: TFunction, test: Test, r: RecordGap) {
  const level = t(`gamification.insights.level.${r.scopeLevel}`, { defaultValue: r.scopeLevel });
  if (r.held) return t('gamification.insights.held', { level });
  if (r.reached) return t('gamification.insights.reached', { level });
  const o = {
    gap: fmtValue(r.gap, test.decimals),
    unit: test.unit,
    level,
    value: fmtValue(r.value, test.decimals),
  };
  return r.holderName
    ? t('gamification.insights.gap', { ...o, holder: r.holderName })
    : t('gamification.insights.gapNoHolder', o);
}

/** Distance to records and the standing in the athlete's district category (P16-T04). */
export function Insights({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['gamification', 'insights', athleteId],
    queryFn: () => client.gamification.insights(athleteId),
  });
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const v = q.data;
  return (
    <Card>
      <CardHeader
        title={t('gamification.insights.title')}
        description={t('gamification.insights.intro', {
          category: v.ageCategory,
          sex: t(`gamification.boards.sexes.${v.sex}`, { defaultValue: v.sex }),
        })}
      />
      <CardBody>
        {v.tests.length === 0 ? (
          <EmptyState>{t('gamification.insights.empty')}</EmptyState>
        ) : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {v.tests.map((x) => (
              <li key={x.testCode} className="rounded-lg border border-line p-3 text-sm">
                <p className="font-medium">{pick(lang, x.nameEn, x.nameHi)}</p>
                <p className="scoreboard mt-0.5">
                  {t('gamification.insights.best', {
                    value: fmtValue(x.best.value, x.decimals),
                    unit: x.unit,
                  })}
                </p>
                <ul className="mt-2 flex flex-col gap-1">
                  {x.records.map((r) => (
                    <li key={r.scopeLevel + r.source}>{recordLine(t, x, r)}</li>
                  ))}
                  <li className="text-ink-muted">
                    {x.category.reached
                      ? t('gamification.insights.categoryBest')
                      : t('gamification.insights.categoryGap', {
                          gap: fmtValue(x.category.gap, x.decimals),
                          unit: x.unit,
                        })}
                  </li>
                  {x.category.percentile !== null && (
                    <li className="text-ink-muted">
                      {t('gamification.insights.percentile', {
                        pct: fmtNumber(x.category.percentile),
                        count: x.category.participants,
                      })}
                    </li>
                  )}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
