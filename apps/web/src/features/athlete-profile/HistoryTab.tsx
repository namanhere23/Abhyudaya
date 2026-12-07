import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AssessmentSeries } from '@khel/api-client';
import { Chart } from '../../components/charts/Chart';
import { trajectorySpec, type ChartPalette } from '../../components/charts/presets';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Input, Select } from '../../components/ui/fields';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { fmt } from '../analytics';
import { pick, useLang } from '../registry/shared';

/** Assessment history per test and training history, with a test filter and a date range (P11-T03). */
export function HistoryTab({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const { can } = useSession();
  const [testCode, setTest] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const range = { from: from || undefined, to: to || undefined };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3" role="group" aria-label={t('common.filters')}>
        <Field label={t('profile.history.from')}>
          {({ id }) => <Input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}
        </Field>
        <Field label={t('profile.history.to')}>
          {({ id }) => <Input id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}
        </Field>
      </div>
      {can('results.view') !== undefined && (
        <AssessmentHistory athleteId={athleteId} testCode={testCode} onTest={setTest} range={range} />
      )}
      {can('training.view') !== undefined && <TrainingHistory athleteId={athleteId} range={range} />}
    </div>
  );
}

function AssessmentHistory({
  athleteId,
  testCode,
  onTest,
  range,
}: {
  athleteId: string;
  testCode: string;
  onTest: (c: string) => void;
  range: { from?: string; to?: string };
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const all = useQuery({
    queryKey: ['insights', 'assessments', athleteId, range],
    queryFn: () => client.insights.assessmentHistory(athleteId, range),
  });
  if (all.isPending) return <Skeleton className="h-64" />;
  if (all.isError) return <ErrorState error={all.error} onRetry={() => void all.refetch()} />;
  const series = all.data.filter((s) => !testCode || s.testCode === testCode);
  return (
    <Card>
      <CardHeader
        title={t('profile.history.assessments')}
        actions={
          <Field label={t('profile.history.test')} className="min-w-48">
            {({ id }) => (
              <Select id={id} value={testCode} onChange={(e) => onTest(e.target.value)}>
                <option value="">{t('profile.history.allTests')}</option>
                {all.data.map((s) => (
                  <option key={s.testCode} value={s.testCode}>
                    {pick(lang, s.nameEn, s.nameHi)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        }
      />
      <CardBody className="grid gap-4 lg:grid-cols-2">
        {series.length === 0 ? (
          <EmptyState>{t('profile.history.empty')}</EmptyState>
        ) : (
          series.map((s) => <SeriesChart key={s.testCode} s={s} />)
        )}
      </CardBody>
    </Card>
  );
}

function SeriesChart({ s }: { s: AssessmentSeries }) {
  const { t } = useTranslation();
  const lang = useLang();
  const name = pick(lang, s.nameEn, s.nameHi);
  const build = useCallback(
    (p: ChartPalette) =>
      trajectorySpec(
        {
          seriesName: name,
          unit: s.unit,
          lowerIsBetter: s.direction === 'lower',
          points: s.points
            .filter((x) => x.value !== null)
            .map((x) => ({
              date: x.measuredOn,
              value: Math.round(x.value! * 10 ** s.decimals) / 10 ** s.decimals,
            })),
          labels: {
            date: t('profile.history.date'),
            value: t('profile.history.value'),
            expectedLow: '',
            expectedHigh: '',
            expected: '',
          },
        },
        p,
      ),
    [name, s, t],
  );
  const last = s.points.at(-1);
  return (
    <Chart
      title={t('profile.history.chartTitle', { name })}
      subtitle={
        last?.percentile !== null && last?.percentile !== undefined
          ? `${t('profile.history.percentile')} ${fmt(last.percentile, 0)}`
          : undefined
      }
      build={build}
      height={200}
      dataAsOf={last?.measuredOn}
      exportName={`history-${s.testCode}`}
    />
  );
}

function TrainingHistory({ athleteId, range }: { athleteId: string; range: { from?: string; to?: string } }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['insights', 'training', athleteId, range],
    queryFn: () => client.insights.trainingHistory(athleteId, { ...range, limit: 100 }),
  });
  return (
    <Card>
      <CardHeader title={t('profile.history.training')} />
      <CardBody>
        {q.isPending ? (
          <Skeleton className="h-40" />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : q.data.length === 0 ? (
          <EmptyState>{t('profile.history.noSessions')}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-ink-muted">
                <tr>
                  <th className="px-2 py-2 text-start font-medium">{t('profile.history.date')}</th>
                  <th className="px-2 py-2 text-start font-medium">{t('profile.history.squad')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('profile.history.minutes')}</th>
                  <th className="px-2 py-2 text-start font-medium">{t('profile.history.attendance')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('profile.history.rpe')}</th>
                  <th className="px-2 py-2 text-end font-medium">{t('profile.history.load')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {q.data.map((r) => (
                  <tr key={r.sessionId}>
                    <td className="px-2 py-2 tabular">{fmtDate(r.sessionDate)}</td>
                    <td className="px-2 py-2">{r.squadName}</td>
                    <td className="px-2 py-2 text-end tabular">{r.actualMinutes}</td>
                    <td className="px-2 py-2">
                      {t(`training.status.${r.status}`, { defaultValue: r.status })}
                    </td>
                    <td className="px-2 py-2 text-end tabular">{fmt(r.rpe ?? r.squadRpe, 0)}</td>
                    <td className="px-2 py-2 text-end tabular">{fmt(r.load, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
