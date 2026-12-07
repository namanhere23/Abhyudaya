import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Gauge,
  HeartPulse,
  Minus,
  Move,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { MetricTrend } from '@khel/api-client';

/** Metric icons by the name stored with each metric definition (data, so new metrics need no code). */
const ICONS: Record<string, LucideIcon> = { zap: Zap, gauge: Gauge, 'heart-pulse': HeartPulse, move: Move };
export const metricIcon = (name: string): LucideIcon => ICONS[name] ?? Activity;

export const fmt = (v: number | null | undefined, d = 1) =>
  v === null || v === undefined ? '—' : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-IN');

/** Trend arrow and word; a trend is only "Improving" or "Falling" when a test changed reliably. */
export function TrendText({ trend }: { trend: MetricTrend | null }) {
  const { t } = useTranslation();
  const dir = trend?.direction ?? null;
  const Icon = dir === 'up' ? ArrowUpRight : dir === 'down' ? ArrowDownRight : Minus;
  return (
    <span
      className="inline-flex items-center gap-1 text-sm text-ink-muted"
      title={
        trend?.slopePerYear != null
          ? t('analytics.trendHint', { slope: fmt(trend.slopePerYear), cycles: trend.cycles })
          : undefined
      }
    >
      <Icon aria-hidden className="size-4" />
      {t(`analytics.trend.${dir ?? 'none'}`)}
    </span>
  );
}
