/**
 * Chart presets (PRD §13.6). Each returns an ECharts option plus the table behind it, so every chart has a
 * working "View as table". Colours are passed in (theme tokens), never hardcoded here.
 */
import type { EChartsCoreOption } from 'echarts/core';
import { binomialFunnelLimits, histogramBins } from '@khel/core';

export interface TableColumn {
  key: string;
  label: string;
  numeric?: boolean;
}
export interface ChartTable {
  columns: TableColumn[];
  rows: Record<string, string | number | null>[];
}
export interface ChartSpec {
  option: EChartsCoreOption;
  table: ChartTable;
  /** Accessible one-line summary of what the chart shows. */
  summary: string;
}

export interface ChartPalette {
  series: string[];
  text: string;
  muted: string;
  grid: string;
  reference: string;
  surface: string;
  band: string;
  /** Resolved font stack: ECharts measures label widths with it, so it must be the real family. */
  font: string;
}

const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

function axisBase(p: ChartPalette) {
  return {
    axisLine: { lineStyle: { color: p.grid } },
    axisTick: { show: false },
    axisLabel: { color: p.muted, fontSize: 12 },
    splitLine: { lineStyle: { color: p.grid, width: 1, opacity: 0.7 } },
  };
}
/** Axis title centred along the axis, clear of tick labels and the legend. */
function axisName(name: string | undefined, p: ChartPalette, axis: 'x' | 'y') {
  return name
    ? {
        name,
        nameLocation: 'middle' as const,
        nameGap: axis === 'x' ? 30 : 44,
        nameTextStyle: { color: p.muted, fontSize: 12 },
      }
    : {};
}

function tooltip(p: ChartPalette, trigger: 'item' | 'axis' = 'axis') {
  return {
    trigger,
    confine: true,
    backgroundColor: p.surface,
    borderColor: p.grid,
    textStyle: { color: p.text, fontFamily: p.font },
  };
}

function base(p: ChartPalette, legend: boolean) {
  return {
    color: p.series,
    textStyle: { fontFamily: p.font, color: p.text },
    grid: { left: 8, right: 64, top: legend ? 40 : 16, bottom: 8, containLabel: true },
    legend: legend
      ? {
          type: 'scroll',
          top: 0,
          left: 0,
          right: 0,
          pageIconColor: p.text,
          pageTextStyle: { color: p.muted },
          icon: 'roundRect',
          itemWidth: 12,
          itemHeight: 6,
          itemGap: 16,
          textStyle: { color: p.text, fontSize: 12 },
        }
      : undefined,
    tooltip: tooltip(p),
    animationDuration: 250,
  };
}

/* ------------------------------ trajectory ------------------------------ */
export interface TrajectoryInput {
  seriesName: string;
  unit: string;
  points: { date: string; value: number }[];
  /** Expected range for the athlete's age band (e.g. P25–P75 of the cohort). */
  band?: { date: string; low: number; high: number }[];
  /** Lower is better for timed tests: the axis is inverted so "up" always means improvement. */
  lowerIsBetter?: boolean;
  labels: { date: string; value: string; expectedLow: string; expectedHigh: string; expected: string };
}

export function trajectorySpec(input: TrajectoryInput, p: ChartPalette): ChartSpec {
  const bandByDate = new Map((input.band ?? []).map((b) => [b.date, b]));
  const dates = [
    ...new Set([...input.points.map((x) => x.date), ...(input.band ?? []).map((b) => b.date)]),
  ].sort();
  const valueByDate = new Map(input.points.map((x) => [x.date, x.value]));
  const last = input.points[input.points.length - 1];
  const series: unknown[] = [];
  if (input.band?.length) {
    series.push(
      {
        name: '__low',
        type: 'line',
        stack: 'band',
        symbol: 'none',
        lineStyle: { opacity: 0 },
        data: dates.map((d) => bandByDate.get(d)?.low ?? null),
        tooltip: { show: false },
        silent: true,
      },
      {
        name: input.labels.expected,
        type: 'line',
        stack: 'band',
        symbol: 'none',
        lineStyle: { opacity: 0 },
        areaStyle: { color: p.band, opacity: 1 },
        data: dates.map((d) => {
          const b = bandByDate.get(d);
          return b ? round(b.high - b.low, 4) : null;
        }),
        silent: true,
      },
    );
  }
  series.push({
    name: input.seriesName,
    type: 'line',
    data: dates.map((d) => valueByDate.get(d) ?? null),
    connectNulls: true,
    symbolSize: 8,
    lineStyle: { width: 2, color: p.series[0] },
    itemStyle: { color: p.series[0], borderColor: p.surface, borderWidth: 2 },
    endLabel: last
      ? { show: true, formatter: `${last.value} ${input.unit}`, color: p.text, fontWeight: 600 }
      : undefined,
  });
  return {
    summary: `${input.seriesName}: ${input.points.length} measurements${last ? `, latest ${last.value} ${input.unit}` : ''}`,
    option: {
      ...base(p, false),
      xAxis: {
        type: 'category',
        data: dates,
        boundaryGap: false,
        ...axisBase(p),
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        scale: true,
        inverse: Boolean(input.lowerIsBetter),
        ...axisBase(p),
      },
      series,
    },
    table: {
      columns: [
        { key: 'date', label: input.labels.date },
        { key: 'value', label: input.labels.value, numeric: true },
        ...(input.band?.length
          ? [
              { key: 'low', label: input.labels.expectedLow, numeric: true },
              { key: 'high', label: input.labels.expectedHigh, numeric: true },
            ]
          : []),
      ],
      rows: dates.map((d) => ({
        date: d,
        value: valueByDate.get(d) ?? null,
        low: bandByDate.get(d)?.low ?? null,
        high: bandByDate.get(d)?.high ?? null,
      })),
    },
  };
}

/* --------------------------- line history (multi) --------------------------- */
export function lineSpec(
  input: {
    categories: string[];
    series: { name: string; values: (number | null)[] }[];
    unit?: string;
    labels: { category: string };
  },
  p: ChartPalette,
): ChartSpec {
  const legend = input.series.length > 1;
  const responsiveLabels = input.series.length > 0 && input.series.length <= 4;
  return {
    summary: `${input.series.map((s) => s.name).join(', ')} over ${input.categories.length} periods`,
    option: {
      ...base(p, legend),
      xAxis: {
        type: 'category',
        data: input.categories,
        boundaryGap: false,
        ...axisBase(p),
        splitLine: { show: false },
      },
      yAxis: { type: 'value', ...axisName(input.unit, p, 'y'), ...axisBase(p) },
      series: input.series.map((s, i) => ({
        name: s.name,
        type: 'line',
        data: s.values,
        // ECharts anchors the first animated label to index zero. A missing first reading has no y coordinate.
        ...(s.values[0] == null && { animation: false }),
        symbolSize: 8,
        lineStyle: { width: i === 0 ? 3 : 2 },
        itemStyle: { borderColor: p.surface, borderWidth: 2 },
        endLabel:
          input.series.length <= 4
            ? { show: true, formatter: '{a}', color: p.text, width: 136, overflow: 'truncate' }
            : undefined,
        z: 10 - i,
      })),
      ...(responsiveLabels && {
        media: [
          {
            query: { maxWidth: 480 },
            option: {
              grid: { right: 12 },
              series: input.series.map(({ name }) => ({ name, endLabel: { show: false } })),
            },
          },
          {
            option: {
              grid: { right: 156 },
              series: input.series.map(({ name }) => ({ name, endLabel: { show: true } })),
            },
          },
        ],
      }),
    },
    table: {
      columns: [
        { key: 'category', label: input.labels.category },
        ...input.series.map((s, i) => ({ key: `s${i}`, label: s.name, numeric: true })),
      ],
      rows: input.categories.map((c, ci) => ({
        category: c,
        ...Object.fromEntries(input.series.map((s, i) => [`s${i}`, s.values[ci] ?? null])),
      })),
    },
  };
}

/* ------------------------------- bar / stacked ------------------------------- */
export function barSpec(
  input: {
    categories: string[];
    series: { name: string; values: number[] }[];
    stacked?: boolean;
    horizontal?: boolean;
    labels: { category: string };
  },
  p: ChartPalette,
): ChartSpec {
  const legend = input.series.length > 1;
  const cat = { type: 'category', data: input.categories, ...axisBase(p), splitLine: { show: false } };
  const val = { type: 'value', min: 0, ...axisBase(p) };
  const radius = input.horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0];
  return {
    summary: `${input.series.map((s) => s.name).join(', ')} across ${input.categories.length} groups`,
    option: {
      ...base(p, legend),
      tooltip: { ...tooltip(p), axisPointer: { type: 'shadow' } },
      xAxis: input.horizontal ? val : cat,
      yAxis: input.horizontal ? cat : val,
      series: input.series.map((s, i) => ({
        name: s.name,
        type: 'bar',
        stack: input.stacked ? 'total' : undefined,
        data: s.values,
        barMaxWidth: 24,
        itemStyle: {
          borderRadius: input.stacked && i < input.series.length - 1 ? 0 : radius,
          borderColor: p.surface,
          borderWidth: input.stacked ? 1 : 0,
        },
        label:
          !input.stacked && input.series.length === 1
            ? { show: true, position: input.horizontal ? 'right' : 'top', color: p.text, fontSize: 12 }
            : undefined,
      })),
    },
    table: {
      columns: [
        { key: 'category', label: input.labels.category },
        ...input.series.map((s, i) => ({ key: `s${i}`, label: s.name, numeric: true })),
      ],
      rows: input.categories.map((c, ci) => ({
        category: c,
        ...Object.fromEntries(input.series.map((s, i) => [`s${i}`, s.values[ci] ?? null])),
      })),
    },
  };
}

/* -------------------------------- funnel plot -------------------------------- */
export interface FunnelUnit {
  name: string;
  /** Denominator, e.g. athletes tested. */
  n: number;
  /** Numerator, e.g. athletes improving. */
  events: number;
}

/**
 * Funnel plot (PRD §13.6: funnel plots, not league tables). Units sit against 95% and 99.8% limits around
 * the overall rate, so small units are not mistaken for outliers.
 */
export function funnelSpec(
  input: {
    units: FunnelUnit[];
    labels: {
      unit: string;
      n: string;
      rate: string;
      average: string;
      limits95: string;
      limits998: string;
      position: string;
      above: string;
      within: string;
      below: string;
    };
  },
  p: ChartPalette,
): ChartSpec {
  const totalN = input.units.reduce((a, u) => a + u.n, 0);
  const overall = totalN ? input.units.reduce((a, u) => a + u.events, 0) / totalN : 0;
  const maxN = Math.max(10, ...input.units.map((u) => u.n));
  const ns = Array.from({ length: 60 }, (_, i) => Math.max(1, Math.round(1 + ((maxN * 1.05 - 1) * i) / 59)));
  const lim = binomialFunnelLimits(overall, ns, [0.95, 0.998]);
  const pointLimits = binomialFunnelLimits(
    overall,
    input.units.map((u) => u.n),
    [0.998],
  );
  const rows = input.units.map((u, i) => {
    const rate = u.n ? u.events / u.n : 0;
    const l = pointLimits[i]!.limits[0]!;
    const position =
      rate > l.high ? input.labels.above : rate < l.low ? input.labels.below : input.labels.within;
    return { unit: u.name, n: u.n, rate: round(rate * 100, 1), position };
  });
  const limitLine = (name: string, idx: 0 | 1, side: 'low' | 'high', dashed: boolean) => ({
    name,
    type: 'line',
    symbol: 'none',
    silent: true,
    lineStyle: { color: p.reference, width: 1, type: dashed ? 'dashed' : 'solid' },
    itemStyle: { color: p.reference },
    data: lim.map((r) => [r.n, round(r.limits[idx]![side] * 100, 2)]),
    tooltip: { show: false },
  });
  return {
    summary: `${input.units.length} units against an average of ${round(overall * 100, 1)}%`,
    option: {
      ...base(p, true),
      tooltip: tooltip(p, 'item'),
      grid: { left: 40, right: 24, top: 40, bottom: 28, containLabel: true },
      xAxis: { type: 'value', min: 0, ...axisName(input.labels.n, p, 'x'), ...axisBase(p) },
      yAxis: { type: 'value', min: 0, max: 100, ...axisName(input.labels.rate, p, 'y'), ...axisBase(p) },
      series: [
        limitLine(input.labels.limits95, 0, 'low', true),
        { ...limitLine(input.labels.limits95, 0, 'high', true), name: input.labels.limits95 },
        limitLine(input.labels.limits998, 1, 'low', false),
        { ...limitLine(input.labels.limits998, 1, 'high', false), name: input.labels.limits998 },
        {
          name: input.labels.average,
          type: 'line',
          symbol: 'none',
          silent: true,
          lineStyle: { color: p.muted, width: 1 },
          itemStyle: { color: p.muted },
          data: [
            [0, round(overall * 100, 2)],
            [maxN * 1.05, round(overall * 100, 2)],
          ],
        },
        {
          name: input.labels.unit,
          type: 'scatter',
          symbolSize: 10,
          itemStyle: { color: p.series[0], borderColor: p.surface, borderWidth: 2 },
          data: rows.map((r) => ({ value: [r.n, r.rate], name: r.unit })),
          tooltip: {
            formatter: (x: { name: string; value: number[] }) =>
              `${x.name}<br/>${input.labels.n}: ${x.value[0]}<br/>${input.labels.rate}: ${x.value[1]}%`,
          },
        },
      ],
    },
    table: {
      columns: [
        { key: 'unit', label: input.labels.unit },
        { key: 'n', label: input.labels.n, numeric: true },
        { key: 'rate', label: input.labels.rate, numeric: true },
        { key: 'position', label: input.labels.position },
      ],
      rows,
    },
  };
}

/* ------------------------- interval (caterpillar) plot ------------------------- */
export interface IntervalUnit {
  name: string;
  estimate: number;
  low: number;
  high: number;
}

/** Caterpillar plot: estimates with intervals, sorted; never a point estimate alone (PRD §13.6). */
export function intervalSpec(
  input: {
    units: IntervalUnit[];
    reference?: number;
    labels: { unit: string; estimate: string; low: string; high: string; reference: string };
  },
  p: ChartPalette,
): ChartSpec {
  const units = [...input.units].sort((a, b) => a.estimate - b.estimate);
  const names = units.map((u) => u.name);
  const labelWidth = Math.min(220, 16 + 7 * Math.max(0, ...names.map((n) => n.length)));
  return {
    summary: `${units.length} estimates with intervals`,
    option: {
      ...base(p, false),
      tooltip: tooltip(p, 'item'),
      grid: {
        left: labelWidth,
        right: 24,
        top: 24,
        bottom: 28,
        containLabel: false,
        outerBoundsMode: 'none',
      },
      yAxis: {
        type: 'category',
        data: names,
        ...axisBase(p),
        axisLabel: { color: p.muted, fontSize: 12, width: labelWidth - 12, overflow: 'truncate' },
        splitLine: { show: false },
      },
      xAxis: { type: 'value', scale: true, ...axisBase(p) },
      series: [
        {
          name: input.labels.estimate,
          type: 'custom',
          renderItem: (
            _params: unknown,
            api: { value: (i: number) => number; coord: (v: [number, number]) => [number, number] },
          ) => {
            const y = api.value(0);
            const lo = api.coord([api.value(2), y]);
            const hi = api.coord([api.value(3), y]);
            const mid = api.coord([api.value(1), y]);
            return {
              type: 'group',
              children: [
                {
                  type: 'line',
                  shape: { x1: lo[0], y1: lo[1], x2: hi[0], y2: hi[1] },
                  style: { stroke: p.series[0], lineWidth: 2 },
                },
                {
                  type: 'circle',
                  shape: { cx: mid[0], cy: mid[1], r: 5 },
                  style: { fill: p.series[0], stroke: p.surface, lineWidth: 2 },
                },
              ],
            };
          },
          encode: { y: 0, x: [1, 2, 3] },
          data: units.map((u, i) => [i, u.estimate, u.low, u.high]),
          markLine:
            input.reference === undefined
              ? undefined
              : {
                  silent: true,
                  symbol: 'none',
                  lineStyle: { color: p.reference, type: 'solid' },
                  label: { formatter: input.labels.reference, color: p.muted },
                  data: [{ xAxis: input.reference }],
                },
        },
      ],
    },
    table: {
      columns: [
        { key: 'unit', label: input.labels.unit },
        { key: 'estimate', label: input.labels.estimate, numeric: true },
        { key: 'low', label: input.labels.low, numeric: true },
        { key: 'high', label: input.labels.high, numeric: true },
      ],
      rows: units.map((u) => ({ unit: u.name, estimate: u.estimate, low: u.low, high: u.high })),
    },
  };
}

/* --------------------------------- histogram --------------------------------- */
export function histogramSpec(
  input: {
    values: number[];
    bins?: number;
    unit?: string;
    marker?: { value: number; label: string };
    labels: { range: string; count: string };
  },
  p: ChartPalette,
): ChartSpec {
  const bins = histogramBins(input.values, input.bins ?? 12);
  const span = bins.length ? bins[bins.length - 1]!.to - bins[0]!.from : 0;
  const digits = span >= 50 ? 0 : span >= 5 ? 1 : 2;
  const fmt = (v: number) => String(round(v, digits));
  const cats = bins.map((b) => `${fmt(b.from)}–${fmt(b.to)}`);
  const markerIdx = input.marker
    ? bins.findIndex((b) => input.marker!.value >= b.from && input.marker!.value <= b.to)
    : -1;
  return {
    summary: `${input.values.length} values in ${bins.length} bins`,
    option: {
      ...base(p, false),
      tooltip: { ...tooltip(p), axisPointer: { type: 'shadow' } },
      xAxis: {
        type: 'category',
        data: cats,
        ...axisName(input.unit, p, 'x'),
        ...axisBase(p),
        splitLine: { show: false },
      },
      yAxis: { type: 'value', min: 0, minInterval: 1, ...axisBase(p) },
      series: [
        {
          name: input.labels.count,
          type: 'bar',
          barCategoryGap: 2,
          data: bins.map((b) => b.count),
          itemStyle: { color: p.series[0], borderRadius: [4, 4, 0, 0] },
          markLine:
            markerIdx >= 0
              ? {
                  silent: true,
                  symbol: 'none',
                  lineStyle: { color: p.text, width: 2 },
                  label: { formatter: input.marker!.label, color: p.text },
                  data: [{ xAxis: markerIdx }],
                }
              : undefined,
        },
      ],
    },
    table: {
      columns: [
        { key: 'range', label: input.labels.range },
        { key: 'count', label: input.labels.count, numeric: true },
      ],
      rows: bins.map((b, i) => ({ range: cats[i]!, count: b.count })),
    },
  };
}

/* ------------------------------ reference lines ------------------------------ */
/**
 * Adds labelled horizontal reference lines (benchmark levels, status thresholds) and an optional shaded
 * range to the first series of a line chart. Lines are dashed and recessive; their values also go into
 * the table view so nothing is chart-only.
 */
export function withReferenceLines(
  spec: ChartSpec,
  lines: { value: number; label: string }[],
  p: ChartPalette,
  area?: { from: number; to: number; label: string },
): ChartSpec {
  const option = spec.option as { series?: Record<string, unknown>[] };
  const [first, ...rest] = option.series ?? [];
  if (!first) return spec;
  const series = [
    {
      ...first,
      markLine: {
        silent: true,
        symbol: 'none',
        lineStyle: { type: 'dashed', color: p.reference, width: 1 },
        label: { formatter: '{b}', position: 'insideEndTop', color: p.muted, fontSize: 11 },
        data: lines.map((l) => ({ name: l.label, yAxis: l.value })),
      },
      ...(area
        ? {
            markArea: {
              silent: true,
              itemStyle: { color: p.band },
              label: { show: true, position: 'insideTopLeft', color: p.muted, fontSize: 11 },
              data: [[{ name: area.label, yAxis: area.from }, { yAxis: area.to }]],
            },
          }
        : {}),
    },
    ...rest,
  ];
  return {
    ...spec,
    option: { ...spec.option, series },
    table: {
      columns: spec.table.columns,
      rows: [
        ...spec.table.rows,
        ...lines.map((l) => {
          const [cat, ...vals] = spec.table.columns;
          return { [cat!.key]: l.label, ...Object.fromEntries(vals.map((c) => [c.key, l.value])) };
        }),
      ],
    },
  };
}

/* ------------------------------ funnel of means ------------------------------ */
export interface MeanFunnelPoint {
  name: string;
  n: number;
  y: number;
  /** The viewer's own unit, drawn apart (a coach's self-position). */
  highlight?: boolean;
}

/**
 * Funnel plot of means against squad size (Spiegelhalter 2005; PRD §15.8): control limits around the
 * target narrow as n grows. The limits come from the server. Points are listed by n, never ranked by value.
 */
export function meanFunnelSpec(
  input: {
    points: MeanFunnelPoint[];
    limits: { n: number; bands: { level: number; lower: number; upper: number }[] }[];
    target?: number;
    labels: {
      unit: string;
      n: string;
      value: string;
      target: string;
      limit: (level: number) => string;
      position: string;
      above: string;
      within: string;
      below: string;
      own: string;
    };
  },
  p: ChartPalette,
): ChartSpec {
  const target = input.target ?? 0;
  const levels = [...new Set(input.limits.flatMap((l) => l.bands.map((b) => b.level)))].sort((a, b) => a - b);
  const outer = levels.at(-1);
  const at = new Map(input.limits.map((l) => [l.n, l.bands]));
  const rows = [...input.points]
    .sort((a, b) => a.n - b.n)
    .map((pt) => {
      const band = at.get(pt.n)?.find((b) => b.level === outer);
      const position = !band
        ? input.labels.within
        : pt.y > band.upper
          ? input.labels.above
          : pt.y < band.lower
            ? input.labels.below
            : input.labels.within;
      return { unit: pt.name, n: pt.n, value: round(pt.y, 2), position, highlight: !!pt.highlight };
    });
  const limitSeries = levels.flatMap((level, i) =>
    (['lower', 'upper'] as const).map((side) => ({
      name: input.labels.limit(level),
      type: 'line',
      symbol: 'none',
      silent: true,
      lineStyle: { color: p.reference, width: 1, type: i === levels.length - 1 ? 'solid' : 'dashed' },
      itemStyle: { color: p.reference },
      data: input.limits.map((l) => [l.n, round(l.bands.find((b) => b.level === level)![side], 3)]),
      tooltip: { show: false },
    })),
  );
  const maxN = Math.max(1, ...input.points.map((x) => x.n), ...input.limits.map((l) => l.n));
  const scatter = (own: boolean) => ({
    name: own ? input.labels.own : input.labels.unit,
    type: 'scatter',
    symbolSize: own ? 14 : 9,
    itemStyle: { color: p.series[own ? 1 : 0], borderColor: p.surface, borderWidth: 2 },
    z: own ? 20 : 10,
    data: rows.filter((r) => r.highlight === own).map((r) => ({ value: [r.n, r.value], name: r.unit })),
    tooltip: {
      formatter: (x: { name: string; value: number[] }) =>
        `${x.name}<br/>${input.labels.n}: ${x.value[0]}<br/>${input.labels.value}: ${x.value[1]}`,
    },
  });
  return {
    summary: `${rows.length} units against control limits around ${target}`,
    option: {
      ...base(p, true),
      tooltip: tooltip(p, 'item'),
      grid: { left: 40, right: 24, top: 40, bottom: 28, containLabel: true },
      xAxis: {
        type: 'value',
        min: 0,
        max: Math.ceil(maxN * 1.05),
        ...axisName(input.labels.n, p, 'x'),
        ...axisBase(p),
      },
      yAxis: { type: 'value', scale: true, ...axisName(input.labels.value, p, 'y'), ...axisBase(p) },
      series: [
        ...limitSeries,
        {
          name: input.labels.target,
          type: 'line',
          symbol: 'none',
          silent: true,
          lineStyle: { color: p.muted, width: 1 },
          itemStyle: { color: p.muted },
          data: [
            [0, target],
            [Math.ceil(maxN * 1.05), target],
          ],
          tooltip: { show: false },
        },
        scatter(false),
        ...(rows.some((r) => r.highlight) ? [scatter(true)] : []),
      ],
    },
    table: {
      columns: [
        { key: 'unit', label: input.labels.unit },
        { key: 'n', label: input.labels.n, numeric: true },
        { key: 'value', label: input.labels.value, numeric: true },
        { key: 'position', label: input.labels.position },
      ],
      rows: rows.map(({ highlight: _h, ...r }) => r),
    },
  };
}
