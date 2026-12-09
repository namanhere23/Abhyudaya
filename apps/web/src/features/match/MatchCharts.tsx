import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { SHOT_TYPES, type MatchAnalysis } from '@khel/core';
import { Chart } from '../../components/charts/Chart';
import { barSpec, withReferenceLines, type ChartPalette } from '../../components/charts/presets';
import { fmtNumber } from '../../lib/format';

/** Shots in each rally, in order, against the match average (P25). */
export function RallyChart({ analysis }: { analysis: MatchAnalysis }) {
  const { t } = useTranslation();
  const { rallies, summary } = analysis;
  const build = useCallback(
    (p: ChartPalette) => {
      const spec = barSpec(
        {
          categories: rallies.map((r) => String(r.index)),
          series: [{ name: t('match.rallies.shots'), values: rallies.map((r) => r.shots) }],
          labels: { category: t('match.rallies.rally') },
        },
        p,
      );
      // No number on every bar: the title gives the average and the longest; the axis, the tooltip and the
      // table give each rally.
      const option = spec.option as { series: Record<string, unknown>[] };
      option.series = option.series.map((s) => ({ ...s, label: { show: false } }));
      return withReferenceLines(
        { ...spec, summary: t('match.rallies.summary', { count: rallies.length }) },
        [
          {
            value: summary.avgRallyShots,
            label: t('match.rallies.average', { shots: fmtNumber(summary.avgRallyShots, 1) }),
          },
        ],
        p,
      );
    },
    [rallies, summary.avgRallyShots, t],
  );
  return (
    <Chart
      title={t('match.rallies.title', {
        avg: fmtNumber(summary.avgRallyShots, 1),
        longest: summary.longestRallyShots,
      })}
      subtitle={t('match.rallies.subtitle')}
      build={build}
      height={240}
      exportName="rallies"
    />
  );
}

/** Each player's shots by type; a type keeps its colour whichever types appear (P25). */
export function ShotMixChart({ analysis, name }: { analysis: MatchAnalysis; name: (key: string) => string }) {
  const { t } = useTranslation();
  const types = useMemo(
    () => SHOT_TYPES.filter((type) => analysis.players.some((p) => p.shots[type] > 0)),
    [analysis.players],
  );
  const build = useCallback(
    (p: ChartPalette) => {
      const spec = barSpec(
        {
          categories: analysis.players.map((pl) => name(pl.key)),
          series: types.map((type) => ({
            name: t(`match.shot.${type}`),
            values: analysis.players.map((pl) => pl.shots[type]),
          })),
          stacked: true,
          horizontal: true,
          labels: { category: t('match.players.player') },
        },
        p,
      );
      const option = spec.option as { series: Record<string, unknown>[]; yAxis: Record<string, unknown> };
      // Players from the top down, in the order of the players table.
      option.yAxis = { ...option.yAxis, inverse: true };
      // Each bar ends rounded on its last segment that has shots, whichever type that is.
      const last = analysis.players.map((pl) =>
        types.reduce((end, type, i) => (pl.shots[type] > 0 ? i : end), -1),
      );
      option.series = option.series.map((s, i) => ({
        ...s,
        color: p.series[SHOT_TYPES.indexOf(types[i]!) % p.series.length],
        data: analysis.players.map((pl, row) => ({
          value: pl.shots[types[i]!],
          itemStyle: { borderRadius: last[row] === i ? [0, 4, 4, 0] : 0 },
        })),
      }));
      return { ...spec, summary: t('match.shots.summary', { players: analysis.players.length }) };
    },
    [analysis.players, name, t, types],
  );
  if (!types.length) return null;
  return (
    <Chart
      title={t('match.shots.title', { count: analysis.shots.length })}
      subtitle={t('match.shots.subtitle')}
      build={build}
      height={Math.max(160, 56 * analysis.players.length + 64)}
      exportName="shots"
    />
  );
}
