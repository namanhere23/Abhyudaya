import { parseCsv } from '../registry/csv';

/** One row read off a result sheet, before anyone has checked it. */
export interface SheetRow {
  rowNo: number;
  name: string;
  dob: string | null;
  institution: string | null;
  event: string | null;
  performance: number | null;
  rank: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
}

type Column = keyof Omit<SheetRow, 'rowNo'>;

/** Header words in English and Hindi that name each column (parsing vocabulary, not business rules). */
const HEADERS: Record<Column, string[]> = {
  name: ['name', 'athlete', 'athlete name', 'player', 'competitor', 'नाम', 'खिलाड़ी'],
  dob: ['dob', 'date of birth', 'birth date', 'जन्म तिथि', 'जन्मतिथि'],
  institution: ['institution', 'school', 'club', 'team', 'hostel', 'संस्था', 'विद्यालय', 'टीम'],
  event: ['event', 'discipline', 'category', 'स्पर्धा', 'इवेंट'],
  performance: ['performance', 'time', 'result', 'mark', 'distance', 'score', 'प्रदर्शन', 'समय', 'परिणाम'],
  rank: ['rank', 'position', 'pos', 'place', 'स्थान'],
  medal: ['medal', 'पदक'],
};

const MEDALS: Record<string, SheetRow['medal']> = {
  gold: 'gold',
  g: 'gold',
  स्वर्ण: 'gold',
  silver: 'silver',
  s: 'silver',
  रजत: 'silver',
  bronze: 'bronze',
  b: 'bronze',
  कांस्य: 'bronze',
};

/** "Gold", "G", "स्वर्ण" → 'gold'; anything else → null. */
export const parseMedal = (raw: string | null | undefined): SheetRow['medal'] =>
  raw ? (MEDALS[norm(raw)] ?? null) : null;

const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[.:_*]/g, '')
    .replace(/\s+/g, ' ');

/** "12.45", "1:02.33" (minutes), "2:01:02" (hours) → seconds or the number; DNF/DNS/DQ → null. */
export function parsePerformance(raw: string): number | null {
  const t = raw.trim().replace(/[a-zA-Z\s]+$/, '');
  if (!t) return null;
  if (/^\d+(:\d{1,2}){1,2}(\.\d+)?$/.test(t)) {
    const parts = t.split(':').map(Number);
    return Math.round(parts.reduce((acc, p) => acc * 60 + p, 0) * 1000) / 1000;
  }
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY or YYYY-MM-DD → ISO date; anything else → null. */
export function parseSheetDate(raw: string): string | null {
  const t = raw.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Splits a sheet into cells, choosing the separator the sheet uses most (title lines often have none). */
function splitLines(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const share = (sep: string) => lines.filter((l) => l.includes(sep)).length / lines.length;
  if (share('\t') >= 0.5) return lines.map((l) => l.split('\t'));
  if (share('|') >= 0.5)
    return lines.map((l) =>
      l.split('|').filter((c, i, a) => !(c.trim() === '' && (i === 0 || i === a.length - 1))),
    );
  if (share(',') >= 0.5) return parseCsv(lines.join('\n'));
  if (share(';') >= 0.5) return lines.map((l) => l.split(';'));
  return lines.map((l) => l.trim().split(/\s{2,}/));
}

/**
 * Reads a result sheet exported as CSV or text (tab, pipe, comma or wide-space separated). The first line
 * that names a "name" column is the header; rows before it are titles. The deterministic fallback for
 * the AI extractor, and the parser for CSV uploads.
 */
export function parseResultSheet(text: string): SheetRow[] {
  const grid = splitLines(text);
  const headerAt = grid.findIndex((cells) => cells.some((c) => HEADERS.name.includes(norm(c))));
  if (headerAt < 0) return [];
  const columns = new Map<number, Column>();
  grid[headerAt]!.forEach((c, i) => {
    const key = (Object.keys(HEADERS) as Column[]).find((k) => HEADERS[k].includes(norm(c)));
    if (key && ![...columns.values()].includes(key)) columns.set(i, key);
  });
  const rows: SheetRow[] = [];
  for (const cells of grid.slice(headerAt + 1)) {
    const get = (k: Column) => {
      for (const [i, key] of columns) if (key === k) return (cells[i] ?? '').trim();
      return '';
    };
    const name = get('name');
    if (!name) continue;
    const rank = Number.parseInt(get('rank'), 10);
    rows.push({
      rowNo: rows.length + 1,
      name,
      dob: parseSheetDate(get('dob')),
      institution: get('institution') || null,
      event: get('event') || null,
      performance: parsePerformance(get('performance')),
      rank: Number.isFinite(rank) ? rank : null,
      medal: parseMedal(get('medal')),
    });
  }
  return rows;
}
