import { useCallback, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { WhatWorksCell } from '@khel/api-client';
import { Chart } from '../../components/charts/Chart';
import { barSpec, type ChartPalette } from '../../components/charts/presets';
import { Card } from '../../components/ui/Card';
import { Select } from '../../components/ui/fields';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang, useLookups } from '../registry/shared';

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

/**
 * What works (FR-ANL-12): how often each kind of intervention was followed by an improvement, by sport and
 * age category, on resolved cases in the user's scope. Descriptive; small groups are not shown.
 */
export function WhatWorksPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const lookups = useLookups();
  const [sport, setSport] = useState('');
  const [ageBand, setAgeBand] = useState('');
  const q = useQuery({
    queryKey: ['what-works', sport, ageBand],
    queryFn: () => client.alerts.whatWorks({ sport: sport || undefined, ageBand: ageBand || undefined }),
  });

  const types = useMemo(() => lookups.data?.reasonCodes.intervention_type ?? [], [lookups.data]);
  const typeLabel = useCallback(
    (code: string) => {
      const x = types.find((r) => r.code === code);
      return x ? pick(lang, x.labelEn, x.labelHi) : code;
    },
    [types, lang],
  );
  const sports = useMemo(() => lookups.data?.sports ?? [], [lookups.data]);
  const sportLabel = useCallback(
    (code: string) => {
      const x = sports.find((s) => s.code === code);
      return x ? pick(lang, x.name, x.nameHi) : code === '-' ? t('whatWorks.noSport') : code;
    },
    [sports, lang, t],
  );
  const cells = q.data?.cells ?? [];
  const shown = cells.filter((c) => !c.suppressed);
  const label = useCallback(
    (c: WhatWorksCell) => `${typeLabel(c.typeCode)} · ${sportLabel(c.sport)} · ${c.ageBand}`,
    [typeLabel, sportLabel],
  );
  const build = useCallback(
    (p: ChartPalette) =>
      barSpec(
        {
          categories: shown.map(label),
          series: [
            {
              name: t('whatWorks.improved'),
              values: shown.map((c) => Math.round((c.improvedShare ?? 0) * 100)),
            },
          ],
          horizontal: true,
          labels: { category: t('whatWorks.group') },
        },
        p,
      ),
    [shown, label, t],
  );
  const bands = [...new Set(cells.map((c) => c.ageBand))].sort();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t('whatWorks.title')}
        intro={t('whatWorks.intro', { years: Math.round((q.data?.lookbackDays ?? 730) / 365) })}
        actions={
          <>
            <Select
              aria-label={t('whatWorks.sport')}
              value={sport}
              onChange={(e) => setSport(e.target.value)}
            >
              <option value="">{t('whatWorks.allSports')}</option>
              {sports.map((s) => (
                <option key={s.code} value={s.code}>
                  {pick(lang, s.name, s.nameHi)}
                </option>
              ))}
            </Select>
            <Select
              aria-label={t('whatWorks.ageBand')}
              value={ageBand}
              onChange={(e) => setAgeBand(e.target.value)}
            >
              <option value="">{t('whatWorks.allAges')}</option>
              {bands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </Select>
          </>
        }
      />
      <p role="note" className="rounded-[var(--radius-input)] border border-line bg-sunken px-4 py-3 text-sm">
        {t('whatWorks.caution', { min: q.data?.minCases ?? 5 })}
      </p>
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !cells.length ? (
        <EmptyState title={t('whatWorks.empty')} />
      ) : (
        <>
          {shown.length > 0 && (
            <Chart
              title={t('whatWorks.chartTitle')}
              definition={t('whatWorks.definition')}
              build={build}
              exportName="what-works"
              height={Math.max(200, 40 * shown.length + 60)}
            />
          )}
          <Card>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">{t('whatWorks.title')}</caption>
                <thead className="text-left text-ink-muted">
                  <tr className="border-b border-line">
                    <th scope="col" className="px-4 py-2 font-medium">
                      {t('whatWorks.intervention')}
                    </th>
                    <th scope="col" className="px-4 py-2 font-medium">
                      {t('whatWorks.sport')}
                    </th>
                    <th scope="col" className="px-4 py-2 font-medium">
                      {t('whatWorks.ageBand')}
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      {t('whatWorks.cases')}
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      {t('whatWorks.improved')}
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      {t('whatWorks.medianDays')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {cells.map((c) => (
                    <tr key={`${c.typeCode}|${c.sport}|${c.ageBand}`}>
                      <td className="px-4 py-2">{typeLabel(c.typeCode)}</td>
                      <td className="px-4 py-2">{sportLabel(c.sport)}</td>
                      <td className="px-4 py-2">{c.ageBand}</td>
                      <td className="px-4 py-2 text-right tabular">{c.cases}</td>
                      {c.suppressed ? (
                        <td colSpan={2} className="px-4 py-2 text-right text-ink-muted">
                          {t('whatWorks.tooFew')}
                        </td>
                      ) : (
                        <>
                          <td className="px-4 py-2 text-right tabular">{pct(c.improvedShare)}</td>
                          <td className="px-4 py-2 text-right tabular">{c.medianDays ?? '—'}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
