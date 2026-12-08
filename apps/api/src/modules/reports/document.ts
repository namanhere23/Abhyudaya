import { formatDateIST, formatDateTimeIST, formatIndianNumber } from '@khel/core';
import { translate, type Lang } from '@khel/i18n';
import { createPdf } from '../../lib/pdf';

export interface ReportTable {
  columns: { label: string; width?: number; align?: 'left' | 'right' }[];
  rows: string[][];
}

export interface ReportSection {
  heading: string;
  /** Running prose, such as an approved narrative (FR-NAR-03). */
  paragraph?: string;
  lines?: [string, string][];
  table?: ReportTable;
  note?: string;
}

/** A report as data: rendered to PDF here, and easy to test without reading PDF bytes. */
export interface ReportDoc {
  title: string;
  place: string;
  period: string;
  periodLabel?: string;
  meta: [string, string][];
  sections: ReportSection[];
  notes: string[];
}

/** Bilingual labels: the report's language first, the other after it. */
export function labeller(lang: Lang) {
  const other: Lang = lang === 'en' ? 'hi' : 'en';
  const both = (key: string, params: Record<string, string | number> = {}) => {
    const a = translate(lang, key, params);
    const b = translate(other, key, params);
    return a === b ? a : `${a} · ${b}`;
  };
  const name = (en: string | null | undefined, hi: string | null | undefined) =>
    lang === 'hi' ? (hi ?? en ?? '—') : en && hi && hi !== en ? `${en} · ${hi}` : (en ?? hi ?? '—');
  return {
    both,
    name,
    one: (key: string, p: Record<string, string | number> = {}) => translate(lang, key, p),
  };
}

export const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`;
export const num = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined ? '—' : formatIndianNumber(v, digits);
export const date = (iso: string | null | undefined) => (iso ? formatDateIST(iso) : '—');
export const right = (label: string, width = 70) => ({ label, width, align: 'right' as const });

/** Renders a report with its watermark on every page. */
export function renderReport(
  doc: ReportDoc,
  watermark: string,
  generatedAt: Date,
  lang: Lang,
): Promise<Buffer> {
  const L = labeller(lang);
  const pdf = createPdf({ title: `${doc.title} — ${doc.place} — ${doc.period}`, watermark });
  pdf.write(doc.title, { size: 16, bold: true, gap: 0.1 });
  pdf.write(doc.place, { size: 12, gap: 0.1 });
  pdf.write(`${doc.periodLabel ?? L.both('reports.pdf.period')}: ${doc.period}`, {
    color: '#555555',
    gap: 0.1,
  });
  for (const [k, v] of doc.meta) pdf.write(`${k}: ${v}`, { color: '#555555', gap: 0.1 });
  pdf.write(`${L.both('reports.pdf.generated')}: ${formatDateTimeIST(generatedAt)}`, {
    color: '#555555',
    gap: 0.8,
  });
  for (const s of doc.sections) {
    pdf.write(s.heading, { size: 12, bold: true, gap: 0.3 });
    if (s.paragraph) pdf.write(s.paragraph, { gap: 0.4 });
    for (const [k, v] of s.lines ?? []) pdf.write(`${k}: ${v}`, { gap: 0.15 });
    if (s.lines?.length) pdf.doc.moveDown(0.4);
    if (s.table) {
      if (s.table.rows.length) pdf.table(s.table.columns, s.table.rows);
      else pdf.write(L.both('reports.pdf.none'), { color: '#555555', gap: 0.6 });
    }
    if (s.note) pdf.write(s.note, { size: 8, color: '#555555', gap: 0.6 });
  }
  for (const n of doc.notes) pdf.write(n, { size: 8, color: '#555555', gap: 0.2 });
  return pdf.finish();
}
