import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { classOf } from '@khel/core';
import type { DashboardSummary, MapDistrict } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { readChartPalette } from '../../components/charts/theme';
import { pick, useLang } from '../registry/shared';
import { dashboardUrl, pct } from './shared';

type Measure = 'testCoverage' | 'stalledRate';
const W = 640;
const H = 420;
const PAD = 24;

/**
 * District map (FR-DSH-08): one dot per district headquarters, shaded by class of the chosen measure, with
 * a legend of class breaks and a table equivalent. Official boundaries replace the dots when supplied [C].
 */
export function DistrictMap({ map, period }: { map: NonNullable<DashboardSummary['map']>; period: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const [measure, setMeasure] = useState<Measure>('testCoverage');
  const [asTable, setAsTable] = useState(false);
  const breaks = map.breaks[measure];
  const hue = readChartPalette().series[measure === 'testCoverage' ? 0 : 1]!;
  const classes = breaks.length + 1;
  const opacity = (c: number) => 0.25 + (0.75 * c) / Math.max(1, classes - 1);
  const placed = useMemo(() => {
    const pts = map.districts.filter((d) => d.lat !== null && d.lng !== null);
    const lats = pts.map((d) => d.lat!);
    const lngs = pts.map((d) => d.lng!);
    const [minLat, maxLat, minLng, maxLng] = [
      Math.min(...lats),
      Math.max(...lats),
      Math.min(...lngs),
      Math.max(...lngs),
    ];
    const sx = (W - 2 * PAD) / Math.max(0.01, maxLng - minLng);
    const sy = (H - 2 * PAD) / Math.max(0.01, maxLat - minLat);
    const s = Math.min(sx, sy);
    return pts.map((d) => ({ d, x: PAD + (d.lng! - minLng) * s, y: H - PAD - (d.lat! - minLat) * s }));
  }, [map.districts]);
  const bounds = [0, ...breaks, 1];
  const value = (d: MapDistrict) => d[measure];
  const name = (d: MapDistrict) => pick(lang, d.name, d.nameHi);

  return (
    <Card>
      <CardHeader
        title={t('dash.map.title', { measure: t(`dash.map.measure.${measure}`) })}
        description={t('dash.map.note')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              <span className="text-ink-muted">{t('dash.map.choose')}</span>
              <select
                className="h-9 rounded-[var(--radius-input)] border border-line-strong bg-surface px-2 text-sm"
                value={measure}
                onChange={(e) => setMeasure(e.target.value as Measure)}
              >
                <option value="testCoverage">{t('dash.map.measure.testCoverage')}</option>
                <option value="stalledRate">{t('dash.map.measure.stalledRate')}</option>
              </select>
            </label>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setAsTable((v) => !v)}
              aria-pressed={asTable}
            >
              {asTable ? t('dash.map.showMap') : t('dash.map.showTable')}
            </Button>
          </div>
        }
      />
      <CardBody className="flex flex-col gap-4">
        {asTable ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                {t('dash.map.title', { measure: t(`dash.map.measure.${measure}`) })}
              </caption>
              <thead>
                <tr className="border-b border-line text-left text-ink-muted">
                  <th className="py-2 font-medium">{t('dash.map.district')}</th>
                  <th className="py-2 text-right font-medium">{t('dash.map.athletes')}</th>
                  <th className="py-2 text-right font-medium">{t(`dash.map.measure.${measure}`)}</th>
                </tr>
              </thead>
              <tbody>
                {map.districts.map((d) => (
                  <tr key={d.id} className="border-b border-line">
                    <td className="py-1.5">
                      <Link className="hover:underline" to={dashboardUrl('district', d.id, period)}>
                        {name(d)}
                      </Link>
                    </td>
                    <td className="py-1.5 text-right tabular">{d.athletes}</td>
                    <td className="py-1.5 text-right tabular">{pct(value(d))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={t('dash.map.title', { measure: t(`dash.map.measure.${measure}`) })}
            className="h-auto w-full max-w-3xl"
          >
            {placed.map(({ d, x, y }) => {
              const v = value(d);
              const c = v === null ? null : classOf(v, breaks);
              return (
                <Link
                  key={d.id}
                  to={dashboardUrl('district', d.id, period)}
                  aria-label={`${name(d)}: ${pct(v)}`}
                >
                  <circle
                    cx={x}
                    cy={y}
                    r={6 + Math.min(10, Math.sqrt(d.athletes))}
                    fill={c === null ? 'transparent' : hue}
                    fillOpacity={c === null ? 0 : opacity(c)}
                    stroke={c === null ? 'currentColor' : 'var(--color-surface, #fff)'}
                    strokeOpacity={c === null ? 0.4 : 1}
                    strokeWidth={2}
                  >
                    <title>{`${name(d)}: ${pct(v)}`}</title>
                  </circle>
                </Link>
              );
            })}
          </svg>
        )}
        <div
          aria-label={t('dash.map.legend')}
          className="flex flex-wrap items-center gap-3 text-xs text-ink-muted"
        >
          <span className="font-medium">{t('dash.map.legend')}</span>
          {Array.from({ length: classes }, (_, c) => (
            <span key={c} className="inline-flex items-center gap-1.5">
              <svg width="12" height="12" aria-hidden>
                <circle cx="6" cy="6" r="6" fill={hue} fillOpacity={opacity(c)} />
              </svg>
              {pct(bounds[c])}–{pct(bounds[c + 1])}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <svg width="12" height="12" aria-hidden>
              <circle
                cx="6"
                cy="6"
                r="5"
                fill="none"
                stroke="currentColor"
                strokeOpacity={0.4}
                strokeWidth={2}
              />
            </svg>
            {t('dash.map.noValue')}
          </span>
        </div>
      </CardBody>
    </Card>
  );
}
