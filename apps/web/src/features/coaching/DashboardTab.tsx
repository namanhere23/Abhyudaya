import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { ProgressStatus } from '@khel/core';
import { KpiTile } from '../../components/data/KpiTile';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { StatusChip } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { fmtPct, fmtSigned } from './shared';

const STATUSES: ProgressStatus[] = ['on_track', 'watch', 'stalled', 'declining', 'insufficient_data'];

/** How the coach's squads are doing now (FR-COA-01): logging, attendance, coverage, status and metrics. */
export function DashboardTab({ coachId }: { coachId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['coaching', 'profile', coachId],
    queryFn: () => client.coaching.profile(coachId),
  });
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const p = q.data;
  const days = p.windows.activityDays;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile label={t('coaching.profile.athletes')} value={String(p.athletes)} />
        <KpiTile
          label={t('coaching.profile.logging')}
          value={fmtPct(p.logging.rate)}
          context={t('coaching.profile.loggingHint', {
            logged: p.logging.logged,
            expected: p.logging.expected,
            days,
          })}
        />
        <KpiTile
          label={t('coaching.profile.attendance')}
          value={fmtPct(p.attendance.rate)}
          context={t('coaching.profile.attendanceHint', { days })}
        />
        <KpiTile
          label={t('coaching.profile.coverage')}
          value={fmtPct(p.testCoverage.rate)}
          context={t('coaching.profile.coverageHint', {
            tested: p.testCoverage.tested,
            athletes: p.testCoverage.athletes,
            days: p.windows.coverageDays,
          })}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title={t('coaching.profile.squadsTitle')} />
          <CardBody>
            {p.squads.length ? (
              <ul className="flex flex-col gap-2 text-sm">
                {p.squads.map((s) => (
                  <li key={s.id} className="flex justify-between gap-2 border-b border-line pb-2">
                    <span>
                      <Link className="font-medium underline" to={`/squads/${s.id}`}>
                        {s.name}
                      </Link>{' '}
                      · {pick(lang, s.sportName, s.sportNameHi)} · {s.institutionName}
                    </span>
                    <span className="text-ink-muted tabular">
                      {t(`coaching.profile.role.${s.role}`)} ·{' '}
                      {t('coaching.profile.athletesIn', { n: s.athletes })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{t('coaching.profile.noSquads')}</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('coaching.profile.statusMix')} />
          <CardBody>
            <ul className="flex flex-wrap gap-3">
              {STATUSES.filter((s) => p.statusMix[s]).map((s) => (
                <li key={s} className="flex items-center gap-2">
                  <StatusChip status={s} size="sm" />
                  <span className="text-sm font-semibold tabular">{p.statusMix[s]}</span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
      <Card>
        <CardHeader title={t('coaching.profile.metrics')} />
        <CardBody>
          {p.metrics.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {p.metrics.map((m) => (
                <li key={m.code} className="flex flex-col">
                  <span className="text-sm text-ink-muted">{pick(lang, m.nameEn, m.nameHi)}</span>
                  <span className="text-xl font-semibold tabular">{Math.round(m.latestMean)}</span>
                  <span className="text-xs text-ink-muted">
                    {m.meanChange === null
                      ? t('coaching.profile.noChange')
                      : t('coaching.profile.metricChange', { change: fmtSigned(m.meanChange), n: m.n })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>{t('coaching.history.empty')}</EmptyState>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
