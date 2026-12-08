import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import type { DashboardChild, DashboardSummary } from '@khel/api-client';
import { Chart } from '../../components/charts/Chart';
import { barSpec, funnelSpec, lineSpec, type ChartPalette } from '../../components/charts/presets';
import { DataTable } from '../../components/data/DataTable';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { fmtDate, fmtNumber } from '../../lib/format';
import { pick, useLang } from '../registry/shared';
import { dashboardUrl, pct, pct1, periodLabel } from './shared';

const childHref = (s: DashboardSummary, c: DashboardChild) =>
  s.childLevel === 'athlete' ? `/athletes/${c.id}` : dashboardUrl(s.childLevel, c.id, s.period.key);

/** The units one level down (FR-DSH-02): a sortable table to drill into, and their funnel plot. */
export function ChildrenSection({ summary }: { summary: DashboardSummary }) {
  const { t } = useTranslation();
  const lang = useLang();
  const level = t(`dash.level.${summary.childLevel}`);
  const columns = useMemo<ColumnDef<DashboardChild, unknown>[]>(
    () => [
      {
        id: 'name',
        header: t('dash.col.name'),
        accessorFn: (c) => pick(lang, c.name, c.nameHi),
        cell: ({ row, getValue }) => (
          <Link className="font-medium text-action hover:underline" to={childHref(summary, row.original)}>
            {getValue<string>()}
          </Link>
        ),
      },
      { id: 'athletes', header: t('dash.col.athletes'), accessorKey: 'athletes', meta: { numeric: true } },
      ...(
        [
          ['testCoverage', 'testCoverage'],
          ['attendanceRate', 'attendance'],
        ] as const
      ).map(([key, label]) => ({
        id: key,
        header: t(`dash.col.${label}`),
        accessorFn: (c: DashboardChild) => c[key],
        cell: ({ getValue }: { getValue: () => unknown }) => pct(getValue() as number | null),
        meta: { numeric: true },
      })),
      {
        id: 'stalled',
        header: t('dash.col.stalled'),
        accessorFn: (c) => (c.withStatus ? c.stalled / c.withStatus : null),
        cell: ({ getValue }) => pct(getValue<number | null>()),
        meta: { numeric: true },
      },
      { id: 'openCases', header: t('dash.col.openCases'), accessorKey: 'openCases', meta: { numeric: true } },
      ...(summary.childLevel === 'athlete'
        ? [
            {
              id: 'status',
              header: t('dash.col.status'),
              accessorFn: (c: DashboardChild) => (c.status ? t(`status.${c.status}`) : '—'),
            },
          ]
        : [
            {
              id: 'dqScore',
              header: t('dash.col.dqScore'),
              accessorFn: (c: DashboardChild) => c.dqScore,
              cell: ({ getValue }: { getValue: () => unknown }) => fmtNumber(getValue() as number | null),
              meta: { numeric: true },
            },
            {
              id: 'facilityIndex',
              header: t('dash.col.facilityIndex'),
              accessorFn: (c: DashboardChild) => c.facilityIndex,
              cell: ({ getValue }: { getValue: () => unknown }) => fmtNumber(getValue() as number | null),
              meta: { numeric: true },
            },
          ]),
    ],
    [t, lang, summary],
  );
  const units = summary.children
    .filter((c) => c.withStatus > 0)
    .map((c) => ({ name: pick(lang, c.name, c.nameHi), n: c.withStatus, events: c.stalled }));
  const funnel = useCallback(
    (p: ChartPalette) =>
      funnelSpec(
        {
          units,
          labels: {
            unit: level,
            n: t('dash.funnel.n'),
            rate: t('dash.funnel.rate'),
            average: t('chart.average'),
            limits95: t('chart.limits95'),
            limits998: t('chart.limits998'),
            position: t('dash.funnel.position'),
            above: t('dash.funnel.above'),
            within: t('dash.funnel.within'),
            below: t('dash.funnel.below'),
          },
        },
        p,
      ),
    [units, level, t],
  );
  if (!summary.children.length) return null;
  const funnelTitle = t('dash.funnel.title', { level: level.toLowerCase() });
  return (
    <div className="flex flex-col gap-4">
      <section className="grid min-w-0 gap-3" aria-label={t(`dash.children.${summary.childLevel}`)}>
        <h2 className="text-lg font-semibold text-ink">{t(`dash.children.${summary.childLevel}`)}</h2>
        <DataTable
          data={summary.children}
          columns={columns}
          caption={t(`dash.children.${summary.childLevel}`)}
          getRowId={(c) => c.id}
          initialSorting={[{ id: 'name', desc: false }]}
          maxHeight={480}
        />
      </section>
      {summary.childLevel !== 'athlete' &&
        (units.length >= 2 ? (
          <Chart
            title={funnelTitle}
            build={funnel}
            definition={t('dash.funnel.definition', { level: level.toLowerCase() })}
            dataAsOf={summary.dataAsOf ? fmtDate(summary.dataAsOf) : undefined}
            exportName="funnel"
            height={340}
          />
        ) : (
          <Card>
            <CardHeader title={funnelTitle} />
            <CardBody className="text-sm text-ink-muted">{t('dash.funnel.empty')}</CardBody>
          </Card>
        ))}
    </div>
  );
}

/** Trend over the last periods (FR-DSH-03): each value as it stood at the period's end. */
export function TrendSection({ summary }: { summary: DashboardSummary }) {
  const { t } = useTranslation();
  const lang = useLang();
  const build = useCallback(
    (p: ChartPalette) =>
      lineSpec(
        {
          categories: summary.trends.map((x) => periodLabel({ key: x.period }, lang)),
          series: [
            { name: t('dash.trends.coverage'), values: summary.trends.map((x) => pct1(x.testCoverage)) },
            { name: t('dash.trends.stalled'), values: summary.trends.map((x) => pct1(x.stalledRate)) },
            { name: t('dash.trends.attendance'), values: summary.trends.map((x) => pct1(x.attendanceRate)) },
            { name: t('dash.trends.caseOnTime'), values: summary.trends.map((x) => pct1(x.caseOnTime)) },
          ],
          unit: '%',
          labels: { category: t('dash.trends.category') },
        },
        p,
      ),
    [summary, lang, t],
  );
  if (summary.trends.length < 2) return null;
  return (
    <Chart
      title={t('dash.trends.title', { count: summary.trends.length })}
      build={build}
      definition={t('dash.trends.definition')}
      exportName="trends"
    />
  );
}

function CountBars({
  title,
  definition,
  category,
  count,
  rows,
  exportName,
}: {
  title: string;
  definition?: string;
  category: string;
  count: string;
  rows: [string, number][];
  exportName: string;
}) {
  const build = useCallback(
    (p: ChartPalette) =>
      barSpec(
        {
          categories: rows.map((r) => r[0]),
          series: [{ name: count, values: rows.map((r) => r[1]) }],
          horizontal: true,
          labels: { category },
        },
        p,
      ),
    [rows, count, category],
  );
  return <Chart title={title} build={build} definition={definition} exportName={exportName} height={240} />;
}

const STATUS_ORDER = ['on_track', 'watch', 'stalled', 'declining', 'insufficient_data'];
const STAGES = ['signals', 'watchlist', 'invited', 'nominated', 'selected'] as const;

/** Status mix, talent pipeline, relative age and metric means for the node. */
export function MixSection({ summary }: { summary: DashboardSummary }) {
  const { t } = useTranslation();
  const lang = useLang();
  const status = useMemo<[string, number][]>(
    () =>
      STATUS_ORDER.filter((s) => summary.statusMix[s] !== undefined).map((s) => [
        t(`status.${s}`),
        summary.statusMix[s]!,
      ]),
    [summary, t],
  );
  const stages = useMemo<[string, number][]>(
    () => STAGES.map((s) => [t(`reports.pdf.stage.${s}`), summary.pipeline[s]]),
    [summary, t],
  );
  const raq = useMemo<[string, number][]>(
    () => ([1, 2, 3, 4] as const).map((q) => [t('dash.raq.q', { n: q }), summary.relativeAge[`q${q}`]]),
    [summary, t],
  );
  const metrics = useMemo<[string, number][]>(
    () => summary.metrics.map((m) => [pick(lang, m.nameEn, m.nameHi), Math.round(m.mean * 10) / 10]),
    [summary, lang],
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {status.length > 0 && (
        <CountBars
          title={t('dash.status.title')}
          category={t('dash.status.category')}
          count={t('dash.status.count')}
          rows={status}
          exportName="status-mix"
        />
      )}
      <CountBars
        title={t('dash.pipeline.title')}
        definition={t('dash.pipeline.definition')}
        category={t('dash.pipeline.category')}
        count={t('dash.pipeline.count')}
        rows={stages}
        exportName="pipeline"
      />
      <CountBars
        title={t('dash.raq.title')}
        definition={t('dash.raq.definition')}
        category={t('dash.raq.category')}
        count={t('dash.raq.count')}
        rows={raq}
        exportName="birth-quarter"
      />
      {metrics.length > 0 && (
        <CountBars
          title={t('dash.metrics.title')}
          category={t('dash.metrics.category')}
          count={t('dash.metrics.mean')}
          rows={metrics}
          exportName="metric-means"
        />
      )}
    </div>
  );
}

/** Case deadlines for the period (FR-ALR SLA): closed, on time, still open, overdue now. */
export function DeadlineSection({ summary }: { summary: DashboardSummary }) {
  const { t } = useTranslation();
  const d = summary.deadlines;
  const items: [string, number][] = [
    ['closed', d.closed],
    ['onTime', d.onTime],
    ['open', d.open],
    ['overdue', d.overdue],
  ];
  return (
    <Card>
      <CardHeader title={t('dash.deadlines.title')} />
      <CardBody>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {items.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-ink-muted">{t(`dash.deadlines.${k}`)}</dt>
              <dd className="text-xl font-semibold tabular">{fmtNumber(v)}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}

/** Institution view extras (FR-DSH-02): untested athletes, coming test days, facilities. */
export function InstitutionSection({ summary }: { summary: DashboardSummary }) {
  const { t } = useTranslation();
  const inst = summary.institution;
  if (!inst) return null;
  const f = inst.facilities;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title={t('dash.institution.events')} />
        <CardBody>
          {inst.upcomingEvents.length ? (
            <ul className="divide-y divide-line text-sm">
              {inst.upcomingEvents.map((e) => (
                <li key={e.id} className="flex justify-between gap-3 py-2">
                  <Link className="text-action hover:underline" to={`/assessments/events/${e.id}`}>
                    {e.name}
                  </Link>
                  <span className="tabular text-ink-muted">{fmtDate(e.on)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">{t('dash.institution.noEvents')}</p>
          )}
          <p className="mt-3 text-sm">
            {t('dash.institution.untested')}: <span className="font-semibold tabular">{inst.untested}</span>
          </p>
        </CardBody>
      </Card>
      <Card>
        <CardHeader
          title={t('dash.institution.facilities')}
          actions={
            <Link
              className="text-sm text-action hover:underline"
              to={`/facilities?institutionId=${summary.node.id}`}
            >
              {t('facilities.title')}
            </Link>
          }
        />
        <CardBody>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <dt className="text-xs text-ink-muted">{t('dash.institution.index')}</dt>
              <dd className="text-xl font-semibold tabular">{fmtNumber(f.index)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">{t('dash.institution.poor')}</dt>
              <dd className="text-xl font-semibold tabular">{f.poor}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">{t('dash.institution.due')}</dt>
              <dd className="text-xl font-semibold tabular">{f.inspectionsDue}</dd>
            </div>
          </dl>
          {f.missing.length > 0 && (
            <p className="mt-3 text-sm">
              {t('dash.institution.missing')}: {f.missing.join(', ')}
            </p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
