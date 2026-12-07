import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { MetricSummary } from '@khel/api-client';
import { Chart } from '../../components/charts/Chart';
import { lineSpec, withReferenceLines, type ChartPalette } from '../../components/charts/presets';
import { Dialog } from '../../components/ui/overlays';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { fmt } from './shared';

/** "How is this calculated?" for one metric: history, every input with its weight, and the levels (FR-ANL-09). */
export function MetricDialog({
  athleteId,
  metric,
  open,
  onOpenChange,
}: {
  athleteId: string;
  metric: MetricSummary;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['analytics', 'metric', athleteId, metric.code],
    queryFn: () => client.analytics.metric(athleteId, metric.code),
    enabled: open,
  });
  const name = pick(lang, metric.nameEn, metric.nameHi);
  const history = useMemo(() => q.data?.history ?? [], [q.data]);
  const levels = useMemo(() => q.data?.levels ?? [], [q.data]);
  // Benchmark levels as dashed lines, so the history reads against the targets (brief: benchmark comparison).
  const build = useCallback(
    (p: ChartPalette) =>
      withReferenceLines(
        lineSpec(
          {
            categories: history.map((h) => fmtDate(h.asOf)),
            series: [{ name, values: history.map((h) => h.score) }],
            labels: { category: t('analytics.cycle') },
          },
          p,
        ),
        levels.map((l) => ({
          value: l.score,
          label: t('profile.metricDetail.level', {
            level: t(`analytics.levels.${l.level}`, { defaultValue: l.level }),
            score: l.score,
          }),
        })),
        p,
      ),
    [history, levels, name, t],
  );
  const changes = history.slice(1).map((h, i) => ({
    asOf: h.asOf,
    score: h.score,
    change: h.score !== null && history[i]!.score !== null ? h.score - history[i]!.score! : null,
  }));
  const ex = q.data?.explanation;
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t('analytics.howCalculated')}
      description={name}
    >
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          <p>{t('analytics.explain.metricIntro', { name })}</p>
          {history.length > 1 && (
            <Chart
              title={t('analytics.historyChart', { name })}
              build={build}
              height={220}
              exportName={`metric-${metric.code}`}
            />
          )}
          {changes.length > 0 && (
            <section aria-labelledby={`change-${metric.code}`}>
              <h3 id={`change-${metric.code}`} className="mb-1 font-semibold text-ink">
                {t('profile.metricDetail.changeTitle')}
              </h3>
              <table className="w-full max-w-md">
                <thead className="text-xs text-ink-muted">
                  <tr>
                    <th className="py-1 text-start font-medium">{t('analytics.cycle')}</th>
                    <th className="py-1 text-end font-medium">{t('analytics.score')}</th>
                    <th className="py-1 text-end font-medium">{t('profile.metricDetail.change')}</th>
                  </tr>
                </thead>
                <tbody>
                  {changes.map((c) => (
                    <tr key={c.asOf}>
                      <td className="py-1 tabular">{fmtDate(c.asOf)}</td>
                      <td className="py-1 text-end tabular">{fmt(c.score, 0)}</td>
                      <td className="py-1 text-end tabular">
                        {c.change === null ? '—' : `${c.change > 0 ? '+' : ''}${fmt(c.change)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {ex && (
            <>
              <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
                <table className="w-full">
                  <thead className="bg-sunken text-xs text-ink-muted">
                    <tr>
                      <th className="px-3 py-2 text-start font-medium">{t('analytics.explain.test')}</th>
                      <th className="px-3 py-2 text-end font-medium">{t('analytics.explain.result')}</th>
                      <th className="px-3 py-2 text-end font-medium">{t('analytics.explain.percentile')}</th>
                      <th className="px-3 py-2 text-end font-medium">{t('analytics.explain.weight')}</th>
                      <th className="px-3 py-2 text-end font-medium">{t('analytics.explain.share')}</th>
                      <th className="px-3 py-2 text-start font-medium">
                        {t('analytics.explain.measuredOn')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {ex.inputs.map((i) => (
                      <tr key={i.resultId}>
                        <td className="px-3 py-2">{pick(lang, i.nameEn, i.nameHi)}</td>
                        <td className="px-3 py-2 text-end tabular">{`${fmt(i.value, 2)} ${i.unit}`}</td>
                        <td className="px-3 py-2 text-end tabular">{fmt(i.percentile)}</td>
                        <td className="px-3 py-2 text-end tabular">{fmt(i.weight, 2)}</td>
                        <td className="px-3 py-2 text-end tabular">{`${fmt(i.share * 100, 0)}%`}</td>
                        <td className="px-3 py-2 tabular">{fmtDate(i.measuredOn)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {ex.missing.length > 0 && (
                <p className="text-ink-muted">
                  {t('analytics.explain.missing', {
                    tests: ex.missing.map((m) => pick(lang, m.nameEn, m.nameHi)).join(', '),
                  })}
                </p>
              )}
              {ex.minCoverage !== undefined && (
                <p className="text-ink-muted">
                  {t('analytics.explain.minCoverage', { percent: fmt(ex.minCoverage * 100, 0) })}
                </p>
              )}
              <p className="text-xs text-ink-muted">
                {t('analytics.explain.versions', {
                  norm: ex.inputs[0]?.normVersion ?? '—',
                  config: q.data?.configVersion ?? '—',
                })}
              </p>
            </>
          )}
          {q.data && (
            <ul className="flex flex-wrap gap-2">
              {q.data.levels.map((l) => (
                <li key={l.level} className="rounded-full border border-line px-3 py-1 text-xs">
                  {`${t(`analytics.levels.${l.level}`, { defaultValue: l.level })} ${l.score}${l.reached ? ' ✓' : ''}`}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Dialog>
  );
}
