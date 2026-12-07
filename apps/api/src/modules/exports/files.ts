import ExcelJS from 'exceljs';
import { exportCsv } from '@khel/core';
import { translate, type Lang } from '@khel/i18n';
import type { Table } from './datasets';

/** The export file: CSV with the watermark as its first line, or a workbook with it above the header. */
export async function exportFile(
  table: Table,
  format: 'csv' | 'xlsx',
  watermark: string,
  lang: Lang,
  baseName: string,
): Promise<{ fileName: string; mimeType: string; bytes: Uint8Array }> {
  const columns = table.columns.map((key) => ({ key, label: translate(lang, `exports.col.${key}`) }));
  if (format === 'csv') {
    // A byte-order mark so spreadsheet programs read Hindi names as UTF-8.
    const text = `\uFEFF${exportCsv(watermark, columns, table.rows)}`;
    return {
      fileName: `${baseName}.csv`,
      mimeType: 'text/csv; charset=utf-8',
      bytes: Buffer.from(text, 'utf8'),
    };
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Khel Pragati';
  wb.subject = watermark;
  const ws = wb.addWorksheet('Export');
  ws.addRow([watermark]);
  ws.mergeCells(1, 1, 1, Math.max(1, columns.length));
  ws.getRow(1).font = { italic: true, color: { argb: 'FF666666' } };
  ws.addRow(columns.map((c) => c.label)).font = { bold: true };
  for (const r of table.rows)
    ws.addRow(
      columns.map((c) => {
        const v = r[c.key];
        // Text that looks like a formula stays text.
        return typeof v === 'string' && /^[=+\-@]/.test(v) ? `'${v}` : (v ?? null);
      }),
    );
  ws.headerFooter.oddFooter = watermark.replace(/&/g, '&&');
  columns.forEach((_, i) => (ws.getColumn(i + 1).width = i === 0 ? 24 : 16));
  const bytes = new Uint8Array(await wb.xlsx.writeBuffer());
  return {
    fileName: `${baseName}.xlsx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    bytes,
  };
}
