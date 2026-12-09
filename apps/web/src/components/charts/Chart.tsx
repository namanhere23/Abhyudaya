import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import * as echarts from 'echarts/core';
import { BarChart, CustomChart, LineChart, ScatterChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { BarChart3, Download, Table2 } from 'lucide-react';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { DefinitionTooltip } from '../ui/overlays';
import { readChartPalette } from './theme';
import type { ChartPalette, ChartSpec, ChartTable } from './presets';

echarts.use([
  LineChart,
  BarChart,
  ScatterChart,
  CustomChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  MarkAreaComponent,
  SVGRenderer,
]);

export interface ChartProps {
  /** States the finding, e.g. "Stalled athletes fell from 14% to 9% since July" (PRD §13.6). */
  title: string;
  subtitle?: ReactNode;
  /** Builds the spec from the active theme's palette. */
  build: (palette: ChartPalette) => ChartSpec;
  definition?: ReactNode;
  dataAsOf?: string;
  height?: number;
  /** File name (without extension) for the CSV export. */
  exportName?: string;
  allowExport?: boolean;
}

/** Every chart: finding as title, definition, freshness, table view and CSV export (PRD §13.6). */
export function Chart({
  title,
  subtitle,
  build,
  definition,
  dataAsOf,
  height = 300,
  exportName,
  allowExport = true,
}: ChartProps) {
  const { t } = useTranslation();
  const [asTable, setAsTable] = useState(false);
  const [themeKey, setThemeKey] = useState(() => document.documentElement.dataset.theme ?? 'light');
  const spec = useMemo(() => build(readChartPalette()), [build, themeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const headingId = useId();

  // Re-read colours when the theme changes.
  useEffect(() => {
    const obs = new MutationObserver(() => setThemeKey(document.documentElement.dataset.theme ?? 'light'));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  return (
    <Card aria-labelledby={headingId}>
      <header className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2 px-4 pt-4 sm:px-5">
        <div className="min-w-0 max-w-[70ch]">
          <h2 id={headingId} className="text-base leading-snug font-semibold text-ink">
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            aria-pressed={asTable}
            icon={
              asTable ? (
                <BarChart3 aria-hidden className="size-4" />
              ) : (
                <Table2 aria-hidden className="size-4" />
              )
            }
            onClick={() => setAsTable((v) => !v)}
          >
            {asTable ? t('common.viewAsChart') : t('common.viewAsTable')}
          </Button>
          {allowExport && <Button
            variant="ghost"
            size="sm"
            icon={<Download aria-hidden className="size-4" />}
            onClick={() => downloadCsv(spec.table, exportName ?? title)}
          >
            {t('chart.exportCsv')}
          </Button>}
        </div>
      </header>
      <div className="px-2 pt-2 pb-3 sm:px-3">
        {asTable ? (
          <ChartDataTable table={spec.table} caption={t('chart.tableCaption', { title })} />
        ) : (
          <EChart spec={spec} height={height} label={`${title}. ${spec.summary}`} />
        )}
      </div>
      {(definition || dataAsOf) && (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-xs text-ink-muted sm:px-5">
          {definition ? <DefinitionTooltip title={title}>{definition}</DefinitionTooltip> : <span />}
          {dataAsOf && <span>{t('chart.dataAsOf', { time: dataAsOf })}</span>}
        </footer>
      )}
    </Card>
  );
}

function EChart({ spec, height, label }: { spec: ChartSpec; height: number; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    try {
      inst.current = echarts.init(el, undefined, { renderer: 'svg' });
    } catch {
      return; // no layout engine (e.g. tests): the table view still works
    }
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => inst.current?.resize()) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      inst.current?.dispose();
      inst.current = null;
    };
  }, []);
  useEffect(() => {
    try {
      inst.current?.setOption(spec.option, { notMerge: true });
    } catch {
      /* ignore render errors in environments without layout */
    }
  }, [spec]);
  // The wrapper carries the label (finding + summary); the canvas itself is hidden from assistive tech,
  // which gets the full data through "View as table".
  return (
    <div role="img" aria-label={label}>
      <div ref={ref} aria-hidden style={{ height, width: '100%' }} />
    </div>
  );
}

export function ChartDataTable({ table, caption }: { table: ChartTable; caption: string }) {
  return (
    <div className="max-h-80 overflow-auto rounded-[var(--radius-input)] border border-line">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-sunken">
          <tr>
            {table.columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={`border-b border-line-strong px-3 py-2.5 text-xs font-semibold text-ink-muted ${c.numeric ? 'text-end' : 'text-start'}`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i} className="h-9">
              {table.columns.map((c) => (
                <td
                  key={c.key}
                  className={`border-b border-line px-3 ${c.numeric ? 'text-end tabular' : ''}`}
                >
                  {r[c.key] ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function tableToCsv(table: ChartTable): string {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    table.columns.map((c) => esc(c.label)).join(','),
    ...table.rows.map((r) => table.columns.map((c) => esc(r[c.key])).join(',')),
  ].join('\n');
}

function downloadCsv(table: ChartTable, name: string) {
  const blob = new Blob(['﻿' + tableToCsv(table)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${
    name
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'chart'
  }.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
