import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { PROGRESS_STATUSES } from '@khel/core';
import { Chart } from '../../components/charts/Chart';
import { Sparkline } from '../../components/charts/Sparkline';
import {
  barSpec,
  funnelSpec,
  histogramSpec,
  intervalSpec,
  trajectorySpec,
  type ChartPalette,
} from '../../components/charts/presets';
import { DataTable } from '../../components/data/DataTable';
import { KpiTile } from '../../components/data/KpiTile';
import { PercentileBar } from '../../components/data/PercentileBar';
import { Badge, StatusChip } from '../../components/ui/StatusChip';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/overlays';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { ProgressRing } from '../../components/ui/misc';
import { useToast } from '../../components/ui/Toast';

/**
 * Demo-only gallery of the Abhyudaya UI components. Values are generated illustrations (seeded, labelled
 * "Sample"), not records: real pages read everything from the API.
 */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function DesignSystemPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const [dialog, setDialog] = useState(false);
  const sample = useMemo(() => {
    const r = seeded(7);
    const units = Array.from({ length: 14 }, (_, i) => {
      const n = Math.round(8 + r() * 90);
      return { name: `Sample unit ${i + 1}`, n, events: Math.round(n * (0.2 + r() * 0.35)) };
    });
    const dates = Array.from({ length: 8 }, (_, i) => `2026-${String(1 + i).padStart(2, '0')}-15`);
    const points = dates.map((d, i) => ({
      date: d,
      value: Math.round((7.4 - i * 0.07 + (r() - 0.5) * 0.12) * 100) / 100,
    }));
    const band = dates.map((d, i) => ({
      date: d,
      low: Math.round((7.0 - i * 0.03) * 100) / 100,
      high: Math.round((7.6 - i * 0.03) * 100) / 100,
    }));
    const values = Array.from({ length: 220 }, () => Math.round((40 + r() * 25 + r() * 25) * 10) / 10);
    return {
      units,
      points,
      band,
      values,
      rows: units.map((u) => ({ ...u, rate: Math.round((u.events / u.n) * 1000) / 10 })),
    };
  }, []);

  const trajectory = useCallback(
    (p: ChartPalette) =>
      trajectorySpec(
        {
          seriesName: 'Sample 30 m sprint',
          unit: 's',
          lowerIsBetter: true,
          points: sample.points,
          band: sample.band,
          labels: {
            date: 'Date',
            value: 'Time (s)',
            expectedLow: 'Expected from',
            expectedHigh: 'Expected to',
            expected: t('chart.expected'),
          },
        },
        p,
      ),
    [sample, t],
  );
  const funnel = useCallback(
    (p: ChartPalette) =>
      funnelSpec(
        {
          units: sample.units,
          labels: {
            unit: 'Unit',
            n: 'Athletes tested',
            rate: 'Improving (%)',
            average: t('chart.average'),
            limits95: t('chart.limits95'),
            limits998: t('chart.limits998'),
            position: 'Position',
            above: 'Above limits',
            within: 'Within limits',
            below: 'Below limits',
          },
        },
        p,
      ),
    [sample, t],
  );
  const interval = useCallback(
    (p: ChartPalette) =>
      intervalSpec(
        {
          units: sample.rows.slice(0, 8).map((u) => ({
            name: u.name,
            estimate: u.rate,
            low: Math.max(0, u.rate - 120 / Math.sqrt(u.n)),
            high: Math.min(100, u.rate + 120 / Math.sqrt(u.n)),
          })),
          reference: 35,
          labels: {
            unit: 'Unit',
            estimate: 'Estimate',
            low: 'Low',
            high: 'High',
            reference: t('chart.average'),
          },
        },
        p,
      ),
    [sample, t],
  );
  const bars = useCallback(
    (p: ChartPalette) =>
      barSpec(
        {
          categories: ['Q1', 'Q2', 'Q3', 'Q4'],
          series: [{ name: 'Sessions logged', values: [212, 248, 231, 266] }],
          labels: { category: 'Quarter' },
        },
        p,
      ),
    [],
  );
  const hist = useCallback(
    (p: ChartPalette) =>
      histogramSpec(
        {
          values: sample.values,
          bins: 12,
          unit: 'cm',
          marker: { value: 61.4, label: 'Sample athlete' },
          labels: { range: 'Range (cm)', count: 'Athletes' },
        },
        p,
      ),
    [sample],
  );

  const columns = useMemo<ColumnDef<(typeof sample.rows)[number], unknown>[]>(
    () => [
      { accessorKey: 'name', header: 'Unit', meta: { filterable: true }, enableHiding: false },
      { accessorKey: 'n', header: 'Tested', meta: { numeric: true } },
      { accessorKey: 'events', header: 'Improving', meta: { numeric: true } },
      { accessorKey: 'rate', header: 'Rate (%)', meta: { numeric: true } },
    ],
    [],
  );

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('nav2.uiKit')}</h1>
        <p className="mt-1 max-w-[70ch] text-ink-muted">
          Abhyudaya UI components with sample values. Status colours appear only on status, always with an icon and
          a label.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          label="Athletes on track"
          value="1,284"
          delta="+46"
          deltaDirection="up"
          deltaTone="good"
          context="since last cycle"
        />
        <KpiTile
          label="Sample 30 m sprint"
          value="6.82"
          unit="s"
          delta="-0.11 s"
          deltaDirection="down"
          deltaTone="good"
          context="lower is better"
          footer={
            <Sparkline values={sample.points.map((p) => p.value)} label="Trend of sample sprint times" />
          }
        />
        <KpiTile
          label="Attendance this month"
          value="87"
          unit="%"
          delta="-2"
          deltaDirection="down"
          deltaTone="bad"
        />
        <KpiTile label="Open cases" value="23" />
      </section>

      <Card>
        <CardHeader title="Status, badges and progress" />
        <CardBody className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-2">
            {PROGRESS_STATUSES.map((s) => (
              <StatusChip key={s} status={s} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>Under 14</Badge>
            <Badge tone="action">Athletics</Badge>
            <Badge tone="insight">New personal best</Badge>
            <ProgressRing value={18} max={24} label="18 of 24 sessions" />
          </div>
          <div className="flex max-w-2xl flex-col gap-3">
            <PercentileBar label="Speed" percentile={82} valueText="6.82 s" />
            <PercentileBar
              label="Power"
              percentile={64}
              valueText="2.21 m"
              band={{ from: 75, to: 100, label: 'Selection standard' }}
            />
            <PercentileBar label="Endurance" percentile={37} valueText="Level 7.4" />
            <PercentileBar label="Agility" percentile={9} valueText="12.40 s" />
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Chart
          title="Sample sprint time improved by 0.5 s over 8 months"
          subtitle="Lower is better; shaded band is the expected range for age and sex"
          build={trajectory}
          definition="Best valid trial per assessment; expected range is P25 to P75 of the age band."
          dataAsOf="06-12-2026"
        />
        <Chart
          title="Two sample units sit outside the 99.8% limits"
          subtitle="Share of athletes improving, by number tested"
          build={funnel}
          definition="Limits come from the overall rate and each unit's size, so small units are judged fairly."
        />
        <Chart title="Sample estimates overlap the state average" build={interval} />
        <Chart title="Sessions logged rose in the last quarter" build={bars} />
        <Chart title="Sample athlete jumps further than most of the age band" build={hist} />
      </div>

      <Card>
        <CardHeader
          title="Data table"
          description="Sort, filter by column, choose columns, sticky header; long lists render only the visible rows."
        />
        <CardBody>
          <DataTable
            data={sample.rows}
            columns={columns}
            caption="Sample units"
            getRowId={(r) => r.name}
            onRowClick={(r) => toast({ message: `${r.name} selected` })}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Feedback and states" />
        <CardBody className="flex flex-col gap-6">
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                toast({
                  message: 'Attendance saved',
                  tone: 'success',
                  onUndo: () => toast({ message: 'Attendance restored' }),
                })
              }
            >
              {t('common.save')}
            </Button>
            <Button variant="secondary" onClick={() => setDialog(true)}>
              Open dialog
            </Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">{t('common.delete')}</Button>
            <Button loading>{t('common.loading')}</Button>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-[var(--radius-card)] border border-line">
              <EmptyState>No sessions logged this week. Log today's session to start the streak.</EmptyState>
            </div>
            <div className="rounded-[var(--radius-card)] border border-line">
              <ErrorState onRetry={() => undefined} />
            </div>
            <div className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-line p-4">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-16" />
              <Skeleton className="h-5 w-3/4" />
            </div>
          </div>
        </CardBody>
      </Card>

      <Dialog
        open={dialog}
        onOpenChange={setDialog}
        title="Confirm attendance"
        description="12 of 14 athletes marked present."
        footer={<Button onClick={() => setDialog(false)}>{t('common.confirm')}</Button>}
      />
    </div>
  );
}
