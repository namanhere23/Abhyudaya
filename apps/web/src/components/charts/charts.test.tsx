import { beforeEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { init } from 'echarts/core';
import { i18n } from '../../lib/i18n';
import { renderWithProviders } from '../../test/render';
import { Chart, tableToCsv } from './Chart';
import {
  barSpec,
  funnelSpec,
  histogramSpec,
  intervalSpec,
  lineSpec,
  meanFunnelSpec,
  trajectorySpec,
  type ChartPalette,
} from './presets';

const P: ChartPalette = {
  series: ['#111111', '#222222'],
  text: '#000',
  muted: '#555',
  grid: '#eee',
  reference: '#444',
  surface: '#fff',
  band: 'rgba(0,0,0,.1)',
  font: 'sans-serif',
};
const funnelLabels = {
  unit: 'Unit',
  n: 'Tested',
  rate: 'Rate',
  average: 'Average',
  limits95: '95%',
  limits998: '99.8%',
  position: 'Position',
  above: 'Above',
  within: 'Within',
  below: 'Below',
};

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

describe('Chart', () => {
  it('shows the finding as title and toggles to a data table with every row', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Chart
        title="Sessions rose in Q4"
        build={(p) =>
          barSpec(
            {
              categories: ['Q1', 'Q2', 'Q3', 'Q4'],
              series: [{ name: 'Sessions', values: [10, 12, 11, 15] }],
              labels: { category: 'Quarter' },
            },
            p,
          )
        }
        definition="Count of logged sessions."
        dataAsOf="06-12-2026"
      />,
    );
    expect(screen.getByRole('heading', { name: 'Sessions rose in Q4' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Sessions rose in Q4/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'View as table' }));
    const table = screen.getByRole('table', { name: /Sessions rose in Q4/ });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(5);
    expect(
      within(rows[4]!)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Q4', '15']);
    expect(screen.getByText('Data as of 06-12-2026')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'View as chart' }));
    expect(screen.queryByRole('table')).toBeNull();
  });
});

describe('chart presets', () => {
  it('keeps missing starting measurements as gaps and draws the series end label at a measured point', () => {
    const spec = lineSpec(
      {
        categories: ['First', 'Second', 'Third'],
        series: [{ name: 'Progress', values: [null, 0, 1] }],
        labels: { category: 'Assessment cycle' },
      },
      P,
    );
    expect(spec.option.series).toMatchObject([
      { animation: false, data: [null, 0, 1], endLabel: { show: true } },
    ]);
    expect(spec.table.rows.map((row) => row.s0)).toEqual([null, 0, 1]);
  });

  it.each([1, 2])('preserves the data and fits labels when a chart with %i series resizes', (count) => {
    const chart = init(null, undefined, { renderer: 'svg', ssr: true, width: 375, height: 240 });
    try {
      const series = [
        { name: 'Coverage', data: [78, 80] },
        { name: 'Attendance', data: [86, 89] },
      ].slice(0, count);
      const spec = lineSpec(
        {
          categories: ['January', 'February'],
          series: series.map(({ name, data }) => ({ name, values: data })),
          unit: '%',
          labels: { category: 'Month' },
        },
        P,
      );
      chart.setOption(spec.option);
      for (const [width, show] of [
        [375, false],
        [800, true],
        [375, false],
      ] as const) {
        chart.resize({ width });
        expect(chart.getOption()).toMatchObject({
          ...(count > 1 && { legend: [{ type: 'scroll' }] }),
          series: series.map((s) => ({ ...s, endLabel: { show } })),
        });
      }
    } finally {
      chart.dispose();
    }
  });

  it('funnel of means lists units by size and places them against the outer limits', () => {
    const limits = [4, 9].map((n) => ({
      n,
      bands: [
        { level: 0.8, lower: -1.28 / Math.sqrt(n), upper: 1.28 / Math.sqrt(n) },
        { level: 0.95, lower: -1.96 / Math.sqrt(n), upper: 1.96 / Math.sqrt(n) },
      ],
    }));
    const spec = meanFunnelSpec(
      {
        points: [
          { name: 'Large', n: 9, y: 0.9 },
          { name: 'Small', n: 4, y: 0.9 },
          { name: 'Me', n: 4, y: -1.2, highlight: true },
        ],
        limits,
        labels: {
          unit: 'Coach',
          n: 'Athletes',
          value: 'Adjusted progress',
          target: 'Expected',
          limit: (l) => `${l * 100}% limits`,
          position: 'Position',
          above: 'Above',
          within: 'Within',
          below: 'Below',
          own: 'You',
        },
      },
      P,
    );
    expect(spec.table.rows.map((r) => r.unit)).toEqual(['Small', 'Me', 'Large']);
    expect(spec.table.rows.map((r) => r.position)).toEqual(['Within', 'Below', 'Above']);
    const series = (spec.option as { series: { name: string }[] }).series.map((x) => x.name);
    expect(series).toEqual([
      '80% limits',
      '80% limits',
      '95% limits',
      '95% limits',
      'Expected',
      'Coach',
      'You',
    ]);
  });

  it('funnel plot classifies units against 99.8% limits and lists them in the table', () => {
    const spec = funnelSpec(
      {
        units: [
          { name: 'Big high', n: 400, events: 240 },
          { name: 'Big low', n: 400, events: 60 },
          { name: 'Small odd', n: 5, events: 4 },
          ...Array.from({ length: 6 }, (_, i) => ({ name: `Typical ${i}`, n: 100, events: 35 })),
        ],
        labels: funnelLabels,
      },
      P,
    );
    const pos = Object.fromEntries(spec.table.rows.map((r) => [r.unit, r.position]));
    expect(pos['Big high']).toBe('Above');
    expect(pos['Big low']).toBe('Below');
    expect(pos['Small odd']).toBe('Within'); // a small unit is not called an outlier
    expect(pos['Typical 0']).toBe('Within');
    expect(spec.table.rows).toHaveLength(9);
  });

  it('trajectory table merges measurements with the expected band by date', () => {
    const spec = trajectorySpec(
      {
        seriesName: '30 m',
        unit: 's',
        lowerIsBetter: true,
        points: [
          { date: '2026-01-10', value: 5.1 },
          { date: '2026-03-10', value: 4.9 },
        ],
        band: [
          { date: '2026-01-10', low: 4.8, high: 5.3 },
          { date: '2026-02-10', low: 4.8, high: 5.2 },
        ],
        labels: {
          date: 'Date',
          value: 'Value',
          expectedLow: 'Low',
          expectedHigh: 'High',
          expected: 'Expected',
        },
      },
      P,
    );
    expect(spec.table.rows.map((r) => r.date)).toEqual(['2026-01-10', '2026-02-10', '2026-03-10']);
    expect(spec.table.rows[1]).toMatchObject({ value: null, low: 4.8, high: 5.2 });
    expect(spec.table.columns.map((c) => c.key)).toEqual(['date', 'value', 'low', 'high']);
    expect((spec.option as { yAxis: { inverse: boolean } }).yAxis.inverse).toBe(true);
  });

  it('interval plot sorts by estimate; histogram counts every value', () => {
    const iv = intervalSpec(
      {
        units: [
          { name: 'B', estimate: 5, low: 3, high: 7 },
          { name: 'A', estimate: 2, low: 1, high: 4 },
        ],
        labels: { unit: 'U', estimate: 'E', low: 'L', high: 'H', reference: 'R' },
      },
      P,
    );
    expect(iv.table.rows.map((r) => r.unit)).toEqual(['A', 'B']);
    const h = histogramSpec(
      { values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], bins: 3, labels: { range: 'Range', count: 'Count' } },
      P,
    );
    expect(h.table.rows.reduce((a, r) => a + Number(r.count), 0)).toBe(10);
  });

  it('CSV export escapes commas, quotes and empty cells', () => {
    const csv = tableToCsv({
      columns: [
        { key: 'a', label: 'Name, full' },
        { key: 'b', label: 'Note' },
      ],
      rows: [{ a: 'Asha "A"', b: null }],
    });
    expect(csv).toBe('"Name, full",Note\n"Asha ""A""",');
  });
});
