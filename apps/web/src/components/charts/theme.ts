import type { ChartPalette } from './presets';

const FALLBACK: ChartPalette = {
  series: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  text: '#12141c',
  muted: '#5b5e6a',
  grid: '#e3e0d8',
  reference: '#464954',
  surface: '#ffffff',
  band: 'rgba(37, 125, 224, 0.12)',
  font: "'Noto Sans Variable', 'Noto Sans Devanagari Variable', sans-serif",
};

/** Reads chart colours from the active theme's CSS tokens (light, dark or outdoor). */
export function readChartPalette(el: Element = document.documentElement): ChartPalette {
  const cs = getComputedStyle(el);
  const v = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
  const series = FALLBACK.series.map((fb, i) => v(`--chart-${i + 1}`, fb));
  return {
    series,
    text: v('--ink', FALLBACK.text),
    muted: v('--chart-axis', FALLBACK.muted),
    grid: v('--chart-grid', FALLBACK.grid),
    reference: v('--chart-reference', FALLBACK.reference),
    surface: v('--surface', FALLBACK.surface),
    band: hexToRgba(series[0]!, 0.14),
    font: v('--ab-font-sans', FALLBACK.font),
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return FALLBACK.band;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
