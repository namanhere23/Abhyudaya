import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import type { LoadPoint } from '@khel/api-client';
import { Chart } from '../../components/charts/Chart';
import { barSpec, type ChartPalette } from '../../components/charts/presets';
import { KpiTile } from '../../components/data/KpiTile';
import { Breadcrumbs } from '../../components/ui/misc';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, PageHeader, useLang } from '../registry/shared';
import { fmtPercent } from './shared';
import { WellnessHistory } from './WellnessPage';

/** Weekly load as one series of bars; values are in the tooltip and the table view, not on every bar. */
function LoadChart({ points, exportName }: { points: LoadPoint[]; exportName: string }) {
  const { t } = useTranslation();
  const build = useCallback(
    (p: ChartPalette) => {
      const spec = barSpec(
        {
          categories: points.map((x) => fmtDate(x.weekStart).slice(0, 5)),
          series: [{ name: t('training.summary.loadSeries'), values: points.map((x) => Math.round(x.load)) }],
          labels: { category: t('training.summary.week') },
        },
        p,
      );
      const series = (spec.option.series as Record<string, unknown>[]).map((s) => ({
        ...s,
        label: { show: false },
      }));
      return { ...spec, option: { ...spec.option, series } };
    },
    [points, t],
  );
  return (
    <Chart
      title={t('training.summary.loadTitle')}
      definition={t('training.summary.loadDefinition')}
      build={build}
      height={240}
      exportName={exportName}
    />
  );
}

const flagText = (t: (k: string) => string, flag: 'streak' | 'rate' | null) =>
  flag ? t(`training.summary.flag.${flag}`) : t('training.summary.noFlag');

/** The athlete profile's Training tab: attendance, absence flag, weekly load and recent wellness. */
export function AthleteTrainingTab({ athleteId, humanId }: { athleteId: string; humanId: string }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['training', 'summary', 'athlete', athleteId],
    queryFn: () => client.training.summary.athlete(athleteId),
  });
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const s = q.data;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiTile
          label={`${t('training.summary.attendance')} · ${t('training.summary.last4')}`}
          value={fmtPercent(s.last4Weeks.rate)}
          context={t('training.summary.rateDefinition')}
        />
        <KpiTile
          label={t('training.summary.season', { from: fmtDate(s.season.from) })}
          value={fmtPercent(s.season.rate)}
          context={`${t('training.summary.sessions')}: ${s.season.sessions}`}
        />
        <KpiTile
          label={t('training.summary.streak')}
          value={String(s.last4Weeks.streak)}
          context={flagText(t, s.flag)}
        />
        <KpiTile
          label={t('training.summary.sessions')}
          value={String(s.last4Weeks.sessions)}
          context={t('training.summary.last4')}
        />
      </div>
      <LoadChart points={s.weeklyLoad} exportName={`load-${humanId}`} />
      <WellnessHistory athleteId={athleteId} />
    </div>
  );
}

/** `/training/squads/:id`: attendance by athlete with absence flags, and the squad's weekly load. */
export function SquadTrainingPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['training', 'summary', 'squad', id],
    queryFn: () => client.training.summary.squad(id),
  });
  const squad = useQuery({
    queryKey: ['training', 'squad-roster', id],
    queryFn: () => client.training.squadRoster(id),
  });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const s = q.data;
  const name = squad.data?.name ?? '';
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs items={[{ label: t('nav.today'), to: '/today' }, { label: name || '…' }]} />
      <PageHeader
        title={name}
        intro={`${t('training.summary.weeks', { count: 4 })} · ${fmtDate(s.from)} – ${fmtDate(s.to)}`}
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiTile
          label={t('training.summary.attendance')}
          value={fmtPercent(s.attendanceRate)}
          context={t('training.summary.rateDefinition')}
        />
        <KpiTile label={t('training.summary.sessions')} value={String(s.sessions)} />
        <KpiTile label={t('training.summary.minutes')} value={fmtNumber(s.minutes)} />
        <KpiTile label={t('training.summary.flagged')} value={String(s.flagged)} />
      </div>
      <LoadChart points={s.weeklyLoad} exportName={`load-${name}`} />
      <section aria-labelledby="by-athlete">
        <h2 id="by-athlete" className="mb-2 text-base font-semibold">
          {t('training.summary.byAthlete')}
        </h2>
        {!s.athletes.length ? (
          <EmptyState>{t('training.summary.noData')}</EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
            <table className="w-full text-sm">
              <thead className="bg-sunken text-xs text-ink-muted">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t('training.injuries.athlete')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('training.summary.attendance')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('training.summary.sessions')}</th>
                  <th className="px-3 py-2 text-end font-medium">{t('training.summary.streak')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('training.summary.flagged')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {s.athletes.map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2">
                      <Link className="font-medium underline" to={`/athletes/${a.id}`}>
                        {pick(lang, a.nameEn, a.nameHi)}
                      </Link>
                    </td>
                    <td className="px-3 py-2 text-end tabular">{fmtPercent(a.rate)}</td>
                    <td className="px-3 py-2 text-end tabular">{a.sessions}</td>
                    <td className="px-3 py-2 text-end tabular">{a.streak}</td>
                    <td className={a.flag ? 'px-3 py-2 font-medium text-danger' : 'px-3 py-2 text-ink-muted'}>
                      {a.flag ? t(`training.summary.flag.${a.flag}`) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
