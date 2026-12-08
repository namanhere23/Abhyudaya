import { useTranslation } from 'react-i18next';
import type { KpiTile as Kpi } from '@khel/api-client';
import { KpiTile } from '../../components/data/KpiTile';
import { DefinitionTooltip } from '../../components/ui/overlays';
import { pick, useLang } from '../registry/shared';
import { kpiDelta, kpiValue } from './shared';
import './kpi-grid.css';

/** KPI row (FR-DSH-03): each tile names its measure, compares with the previous period and explains itself. */
export function KpiGrid({ kpis, previousLabel }: { kpis: Kpi[]; previousLabel: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  if (!kpis.length) return null;
  return (
    <ul className="kpi-grid" aria-label={t('reports.pdf.kpis')}>
      {kpis.map((k) => {
        const name = pick(lang, k.nameEn, k.nameHi);
        const delta = kpiDelta(k);
        return (
          <li key={k.code}>
            <KpiTile
              grouped
              className="h-full"
              label={name}
              value={kpiValue(k.unit, k.value)}
              delta={delta}
              deltaTone={k.trend === 'better' ? 'good' : k.trend === 'worse' ? 'bad' : 'neutral'}
              deltaDirection={k.change === null || k.change === 0 ? 'flat' : k.change > 0 ? 'up' : 'down'}
              context={
                <span>
                  {k.trend && <span className="sr-only">{t(`dash.trend.${k.trend}`)}. </span>}
                  {k.previous === null
                    ? t('dash.noPrevious')
                    : t('dash.previous', { value: kpiValue(k.unit, k.previous) })}
                </span>
              }
              footer={
                <DefinitionTooltip title={name}>
                  <p>{pick(lang, k.definitionEn, k.definitionHi)}</p>
                  <p className="mt-2 text-xs">{previousLabel}</p>
                </DefinitionTooltip>
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
