import { Fragment, useCallback, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { FacilityConditionCode, FacilityOverview } from '@khel/api-client';
import { Chart } from '../../components/charts/Chart';
import { barSpec, lineSpec, type ChartPalette } from '../../components/charts/presets';
import { KpiTile } from '../../components/data/KpiTile';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { Select } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang, useLookups } from '../registry/shared';
import { CONDITIONS, InspectionDialog } from './InspectionDialog';

type Institution = FacilityOverview['institutions'][number];
type Item = Institution['items'][number];

/** Facility monitoring (FR-DSH facility index, P17): index, condition, due inspections and requests. */
export function FacilitiesPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const lookups = useLookups();
  const [params, setParams] = useSearchParams();
  const districtId = params.get('districtId') ?? undefined;
  const institutionId = params.get('institutionId') ?? undefined;
  const filterId = useId();
  const q = useQuery({
    queryKey: ['facilities', 'overview', districtId ?? null, institutionId ?? null],
    queryFn: () => client.dashboards.facilities.overview({ districtId, institutionId }),
  });
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [inspecting, setInspecting] = useState<{
    id: string;
    label: string;
    condition: FacilityConditionCode;
  } | null>(null);
  const typeName = useCallback(
    (code: string) => {
      const ft = lookups.data?.facilityTypes.find((f) => f.code === code);
      return ft ? pick(lang, ft.name, ft.nameHi) : code;
    },
    [lookups.data, lang],
  );
  const canInspect = can('facilities.manage') !== undefined;

  const mix = useCallback(
    (p: ChartPalette) =>
      barSpec(
        {
          categories: CONDITIONS.map((c) => t(`registry.facilities.condition.${c}`)),
          series: [
            { name: t('facilities.count'), values: CONDITIONS.map((c) => q.data?.conditionMix[c] ?? 0) },
          ],
          labels: { category: t('facilities.condition') },
        },
        p,
      ),
    [q.data, t],
  );
  const trend = useCallback(
    (p: ChartPalette) =>
      lineSpec(
        {
          categories: q.data?.trend.map((x) => x.period) ?? [],
          series: [
            {
              name: t('facilities.summary.meanIndex'),
              values: q.data?.trend.map((x) => (x.meanIndex === null ? null : Math.round(x.meanIndex))) ?? [],
            },
          ],
          labels: { category: t('dash.trends.category') },
        },
        p,
      ),
    [q.data, t],
  );
  const districts = useMemo(
    () =>
      [...(lookups.data?.districts ?? [])].sort((a, b) =>
        pick(lang, a.name, a.nameHi).localeCompare(pick(lang, b.name, b.nameHi)),
      ),
    [lookups.data, lang],
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('facilities.title')}
        intro={t('facilities.intro')}
        actions={
          !institutionId &&
          districts.length > 1 && (
            <div className="flex flex-col gap-1">
              <label htmlFor={filterId} className="text-xs font-medium text-ink-muted">
                {t('facilities.col.district')}
              </label>
              <Select
                id={filterId}
                value={districtId ?? ''}
                onChange={(e) => setParams(e.target.value ? { districtId: e.target.value } : {})}
              >
                <option value="">{t('dq.filter.all')}</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {pick(lang, d.name, d.nameHi)}
                  </option>
                ))}
              </Select>
            </div>
          )
        }
      />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.institutions.length ? (
        <EmptyState title={t('facilities.empty')} />
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {(
              [
                ['institutions', fmtNumber(q.data.summary.institutions)],
                ['meanIndex', fmtNumber(q.data.summary.meanIndex, 1)],
                ['items', fmtNumber(q.data.summary.items)],
                ['poor', fmtNumber(q.data.summary.poor)],
                ['due', fmtNumber(q.data.summary.inspectionsDue)],
                ['requests', fmtNumber(q.data.summary.openRequests)],
              ] as const
            ).map(([k, v]) => (
              <li key={k}>
                <KpiTile
                  className="h-full"
                  label={t(`facilities.summary.${k}`)}
                  value={v}
                  context={k === 'due' ? t('facilities.dueHint', { days: q.data.intervalDays }) : undefined}
                />
              </li>
            ))}
          </ul>
          <div className="grid gap-4 lg:grid-cols-2">
            <Chart
              title={t('facilities.conditionMix')}
              build={mix}
              exportName="facility-condition"
              height={240}
            />
            {q.data.trend.length > 1 && (
              <Chart
                title={t('facilities.trend')}
                build={trend}
                definition={t('facilities.trendDefinition')}
                exportName="facility-index"
                height={240}
              />
            )}
          </div>
          <Card>
            <CardHeader title={t('facilities.summary.institutions')} />
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">{t('facilities.summary.institutions')}</caption>
                <thead>
                  <tr className="border-b border-line text-left text-ink-muted">
                    <th className="px-4 py-2 font-medium">{t('facilities.col.institution')}</th>
                    <th className="px-2 py-2 font-medium">{t('facilities.col.district')}</th>
                    <th className="px-2 py-2 text-right font-medium">{t('facilities.col.index')}</th>
                    <th className="px-2 py-2 text-right font-medium">{t('facilities.col.poor')}</th>
                    <th className="px-2 py-2 text-right font-medium">{t('facilities.col.due')}</th>
                    <th className="px-2 py-2 text-right font-medium">{t('facilities.col.requests')}</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {q.data.institutions.map((i) => (
                    <Fragment key={i.id}>
                      <tr className="border-b border-line">
                        <td className="px-4 py-2 font-medium">{pick(lang, i.name, i.nameHi)}</td>
                        <td className="px-2 py-2">{i.districtName}</td>
                        <td className="px-2 py-2 text-right tabular">{fmtNumber(i.index, 1)}</td>
                        <td className="px-2 py-2 text-right tabular">{i.poor}</td>
                        <td className="px-2 py-2 text-right tabular">{i.inspectionsDue}</td>
                        <td className="px-2 py-2 text-right tabular">{i.openRequests}</td>
                        <td className="px-4 py-2 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-expanded={Boolean(open[i.id])}
                            onClick={() => setOpen((o) => ({ ...o, [i.id]: !o[i.id] }))}
                          >
                            {open[i.id] ? t('facilities.hide') : t('facilities.show')}
                            <span className="sr-only">: {pick(lang, i.name, i.nameHi)}</span>
                          </Button>
                        </td>
                      </tr>
                      {open[i.id] && (
                        <tr className="border-b border-line bg-sunken/40">
                          <td colSpan={7} className="px-4 py-3">
                            <Items
                              institution={i}
                              typeName={typeName}
                              canInspect={canInspect}
                              onInspect={(it) =>
                                setInspecting({
                                  id: it.id,
                                  label: `${typeName(it.facilityTypeCode)} · ${pick(lang, i.name, i.nameHi)}`,
                                  condition: it.condition,
                                })
                              }
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
      <InspectionDialog facility={inspecting} onClose={() => setInspecting(null)} canInspect={canInspect} />
    </div>
  );
}

function Items({
  institution,
  typeName,
  canInspect,
  onInspect,
}: {
  institution: Institution;
  typeName: (code: string) => string;
  canInspect: boolean;
  onInspect: (it: Item) => void;
}) {
  const { t } = useTranslation();
  const missing = [...new Set(institution.sports.flatMap((s) => s.missing))];
  return (
    <div className="flex flex-col gap-2">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-ink-muted">
            <th className="py-1 font-medium">{t('facilities.col.type')}</th>
            <th className="py-1 text-right font-medium">{t('facilities.col.count')}</th>
            <th className="py-1 font-medium">{t('facilities.col.condition')}</th>
            <th className="py-1 font-medium">{t('facilities.col.lastInspected')}</th>
            <th className="py-1" />
          </tr>
        </thead>
        <tbody>
          {institution.items.map((it) => (
            <tr key={it.id}>
              <td className="py-1">{typeName(it.facilityTypeCode)}</td>
              <td className="py-1 text-right tabular">{it.count}</td>
              <td className="py-1">
                {t(`registry.facilities.condition.${it.condition}`)}
                {it.inspectionDue && (
                  <Badge tone="action" className="ms-2">
                    {t('facilities.due')}
                  </Badge>
                )}
              </td>
              <td className="py-1 tabular">
                {it.lastInspectedOn ? fmtDate(it.lastInspectedOn) : t('facilities.notInspected')}
              </td>
              <td className="py-1 text-right">
                <Button size="sm" variant="secondary" onClick={() => onInspect(it)}>
                  {canInspect ? t('facilities.inspect') : t('facilities.history')}
                  <span className="sr-only">: {typeName(it.facilityTypeCode)}</span>
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {missing.length > 0 && (
        <p className="text-sm">
          {t('facilities.col.missing')}: {missing.map(typeName).join(', ')}
        </p>
      )}
    </div>
  );
}
