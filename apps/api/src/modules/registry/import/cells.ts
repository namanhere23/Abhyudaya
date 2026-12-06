import { normalisePhone } from '@khel/core';

/** A problem with one cell; messages are rendered in English and Hindi from `import.errors.<code>`. */
export interface CellError {
  row: number;
  column: string;
  code: string;
  params?: Record<string, string | number>;
}

export type Row = { row: number; get(column: string): string };

/** Parsers for the forms people type into spreadsheets. Each returns the value or an error code. */
export type Parsed<T> =
  { ok: true; value: T } | { ok: false; code: string; params?: Record<string, string | number> };
const ok = <T>(value: T): Parsed<T> => ({ ok: true, value });
const bad = <T>(code: string, params?: Record<string, string | number>): Parsed<T> => ({
  ok: false,
  code,
  params,
});

const pad = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD, DD-MM-YYYY, DD/MM/YYYY or DD.MM.YYYY (Indian order); checks the date exists. */
export function parseDate(v: string): Parsed<string> {
  const t = v.trim();
  let y: number, m: number, d: number;
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t)))
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else return bad('invalid_date');
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d)
    return bad('invalid_date');
  return ok(`${y}-${pad(m)}-${pad(d)}`);
}

const SEX: Record<string, 'M' | 'F' | 'X'> = {
  m: 'M',
  male: 'M',
  boy: 'M',
  पुरुष: 'M',
  लड़का: 'M',
  f: 'F',
  female: 'F',
  girl: 'F',
  महिला: 'F',
  लड़की: 'F',
  x: 'X',
  other: 'X',
  अन्य: 'X',
};
export const parseSex = (v: string): Parsed<'M' | 'F' | 'X'> => {
  const s = SEX[v.trim().toLowerCase()];
  return s ? ok(s) : bad('invalid_choice', { options: 'M, F, X' });
};

const YES = new Set(['y', 'yes', 'true', '1', 'हाँ', 'हां']);
const NO = new Set(['n', 'no', 'false', '0', 'नहीं', '']);
export const parseYesNo = (v: string): Parsed<boolean> => {
  const t = v.trim().toLowerCase();
  if (YES.has(t)) return ok(true);
  if (NO.has(t)) return ok(false);
  return bad('invalid_choice', { options: 'yes, no' });
};

export const parsePhone = (v: string): Parsed<string> => {
  const p = normalisePhone(v);
  return p && /^[6-9]\d{9}$/.test(p) ? ok(p) : bad('invalid_phone');
};

export const parseInt0 = (v: string, min: number, max: number): Parsed<number> => {
  const n = Number(v.trim());
  return Number.isInteger(n) && n >= min && n <= max ? ok(n) : bad('invalid_number', { min, max });
};

/** "a; b; c" (semicolons or commas). */
export const parseList = (v: string): string[] =>
  v
    .split(/[;,]/)
    .map((x) => x.trim())
    .filter(Boolean);

const WEEKDAYS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/** "Mon 06:00 90; Wed 16:30 75" → weekly timetable. */
export function parseTimetable(v: string): Parsed<{ weekday: number; start: string; minutes: number }[]> {
  const out: { weekday: number; start: string; minutes: number }[] = [];
  for (const part of parseList(v.replace(/,/g, ';'))) {
    const m = /^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\s+(\d{1,2}):(\d{2})\s+(\d{1,3})$/i.exec(part);
    if (!m) return bad('invalid_timetable');
    const hh = Number(m[2]);
    const mm = Number(m[3]);
    const minutes = Number(m[4]);
    if (hh > 23 || mm > 59 || minutes < 5 || minutes > 480) return bad('invalid_timetable');
    out.push({
      weekday: WEEKDAYS[m[1]!.slice(0, 3).toLowerCase()]!,
      start: `${pad(hh)}:${pad(mm)}`,
      minutes,
    });
  }
  return ok(out);
}

/** Collects cell errors while reading a row. */
export class RowReader {
  readonly errors: CellError[] = [];
  constructor(readonly r: Row) {}

  text(column: string, opts: { required?: boolean; max?: number } = {}): string | null {
    const v = this.r.get(column).trim();
    if (!v) {
      if (opts.required) this.fail(column, 'required');
      return null;
    }
    if (opts.max && v.length > opts.max) {
      this.fail(column, 'too_long', { max: opts.max });
      return null;
    }
    return v;
  }

  parse<T>(column: string, parser: (v: string) => Parsed<T>, opts: { required?: boolean } = {}): T | null {
    const v = this.r.get(column).trim();
    if (!v) {
      if (opts.required) this.fail(column, 'required');
      return null;
    }
    const res = parser(v);
    if (res.ok) return res.value;
    this.fail(column, res.code, res.params);
    return null;
  }

  fail(column: string, code: string, params?: Record<string, string | number>) {
    this.errors.push({ row: this.r.row, column, code, params });
  }
}
