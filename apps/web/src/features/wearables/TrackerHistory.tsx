import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateIST, addDays, isoDate, type WearableTimeline } from '@khel/core';
import { Chart } from '../../components/charts/Chart';
import { lineSpec } from '../../components/charts/presets';

export function TrackerHistory({ report }: { report: WearableTimeline }) {
  const { t } = useTranslation(),
    L = (key: string) => t('wearable.' + key);
  const [selected, select] = useState(report.metrics[0]);
  const metric = selected && report.metrics.includes(selected) ? selected : report.metrics[0];
  if (!metric) return null;
  const values = new Map(report.points.filter((p) => p.metric === metric).map((p) => [p.date, p.value]));
  const dates = Array.from({ length: (report.evidence[0]?.window ?? 0) + 1 }, (_, i) =>
    isoDate(addDays(new Date(report.date), i - (report.evidence[0]?.window ?? 0))),
  );
  return (
    <section>
      <label>
        {L('metric')}{' '}
        <select value={metric} onChange={(e) => select(report.metrics.find((m) => m === e.target.value))}>
          {report.metrics.map((m) => (
            <option key={m} value={m}>
              {L(m)}
            </option>
          ))}
        </select>
      </label>
      <Chart
        title={L('history')}
        allowExport={false}
        build={(palette) =>
          lineSpec(
            {
              categories: dates.map((d) => formatDateIST(d)),
              series: [{ name: L(metric), values: dates.map((d) => values.get(d) ?? null) }],
              labels: { category: L('date') },
            },
            palette,
          )
        }
      />
    </section>
  );
}
