import ExcelJS from 'exceljs';
import { parseCsv } from '@khel/core';
import { ValidationError } from '../../../lib/errors';
import type { Row } from './cells';
import type { ColumnDef } from './columns';

export interface Sheet {
  rows: Row[];
  /** Template columns missing from the header row. */
  missing: string[];
  /** Header cells that match no template column (ignored, reported to help fix typos). */
  unknown: string[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Excel cell → text: dates become YYYY-MM-DD, formulas their result, rich text its plain text. */
function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('result' in v) return cellText(v.result as ExcelJS.CellValue);
    if ('text' in v) return String(v.text);
    if ('hyperlink' in v) return String((v as { hyperlink: string }).hyperlink);
    return '';
  }
  return String(v);
}

async function grid(filename: string, bytes: Buffer): Promise<string[][]> {
  if (/\.csv$/i.test(filename)) return parseCsv(bytes.toString('utf8'));
  if (/\.xlsx$/i.test(filename)) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(bytes as unknown as ArrayBuffer);
    } catch {
      throw new ValidationError('The file could not be read as an Excel workbook');
    }
    const ws = wb.worksheets[0];
    if (!ws) return [];
    const out: string[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      for (let c = 1; c <= ws.columnCount; c++) cells.push(cellText(row.getCell(c).value).trim());
      if (cells.some(Boolean)) out.push(cells);
    });
    return out;
  }
  throw new ValidationError('Upload a .csv or .xlsx file (use the template)');
}

const norm = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/\*$/, '')
    .replace(/[\s-]+/g, '_');

/** Reads the first sheet; headers match the template keys or their Hindi labels, in any order. */
export async function readSheet(
  filename: string,
  bytes: Buffer,
  columns: ColumnDef[],
  maxRows: number,
): Promise<Sheet> {
  const table = await grid(filename, bytes);
  if (!table.length) throw new ValidationError('The file is empty');
  const header = table[0]!.map(norm);
  const index = new Map<string, number>();
  const unknown: string[] = [];
  header.forEach((h, i) => {
    const col = columns.find((c) => c.key === h || norm(c.hi) === h || norm(c.en) === h);
    if (col) index.set(col.key, i);
    else if (h) unknown.push(table[0]![i]!);
  });
  const missing = columns.filter((c) => c.required && !index.has(c.key)).map((c) => c.key);
  const body = table.slice(1);
  if (body.length > maxRows)
    throw new ValidationError(
      `The file has ${body.length} rows; the limit is ${maxRows}. Split it into smaller files.`,
    );
  const rows: Row[] = body.map((cells, i) => ({
    row: i + 2, // spreadsheet row number, counting the header
    get: (column: string) => {
      const at = index.get(column);
      return at === undefined ? '' : (cells[at] ?? '');
    },
  }));
  return { rows, missing, unknown };
}
