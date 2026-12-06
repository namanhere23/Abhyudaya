/** Date, age and number helpers. Dates are ISO strings (YYYY-MM-DD) or Date objects in UTC. */

const MS_PER_DAY = 86_400_000;
const IST_OFFSET_MIN = 330;

export function toDate(d: string | Date): Date {
  if (d instanceof Date) return d;
  // Date-only strings are interpreted as UTC midnight.
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00Z`) : new Date(d);
}

export function isoDate(d: string | Date): string {
  return toDate(d).toISOString().slice(0, 10);
}

/** Decimal age in years on a given date (PRD §15.1), using the mean Gregorian year length. */
export function decimalAge(dob: string | Date, on: string | Date): number {
  return (toDate(on).getTime() - toDate(dob).getTime()) / (MS_PER_DAY * 365.2425);
}

/** Whole years completed (legal age). */
export function ageInYears(dob: string | Date, on: string | Date): number {
  const b = toDate(dob);
  const o = toDate(on);
  let age = o.getUTCFullYear() - b.getUTCFullYear();
  const beforeBirthday =
    o.getUTCMonth() < b.getUTCMonth() || (o.getUTCMonth() === b.getUTCMonth() && o.getUTCDate() < b.getUTCDate());
  if (beforeBirthday) age--;
  return age;
}

export const isMinor = (dob: string | Date, on: string | Date = new Date()): boolean => ageInYears(dob, on) < 18;

export function daysBetween(a: string | Date, b: string | Date): number {
  return Math.round((toDate(b).getTime() - toDate(a).getTime()) / MS_PER_DAY);
}

export function addDays(d: string | Date, days: number): Date {
  return new Date(toDate(d).getTime() + days * MS_PER_DAY);
}

/**
 * Relative-age quarter (PRD §15.7): 1 = born in the first three months after the selection cut-off
 * (oldest in the cohort) … 4 = born in the last three months (youngest).
 * `cutoff` is a month-day such as "01-01" — a sport-level configuration value.
 */
export function relativeAgeQuarter(dob: string | Date, cutoff = '01-01'): 1 | 2 | 3 | 4 {
  const [cm, cd] = cutoff.split('-').map(Number) as [number, number];
  const b = toDate(dob);
  let monthsAfter = b.getUTCMonth() + 1 - cm;
  if (b.getUTCDate() < cd) monthsAfter -= 1;
  monthsAfter = ((monthsAfter % 12) + 12) % 12;
  return (Math.floor(monthsAfter / 3) + 1) as 1 | 2 | 3 | 4;
}

/** Age category such as U14 for a competition season: age on the cutoff date of the season year. */
export function ageCategory(dob: string | Date, seasonYear: number, bands: number[], cutoff = '12-31'): string | null {
  const age = ageInYears(dob, `${seasonYear}-${cutoff}`);
  const sorted = [...bands].sort((a, b) => a - b);
  for (const band of sorted) if (age < band) return `U${band}`;
  return null;
}

function shiftToIst(d: Date): Date {
  return new Date(d.getTime() + IST_OFFSET_MIN * 60_000);
}

/** DD-MM-YYYY in Indian Standard Time (PRD §11.0). */
export function formatDateIST(d: string | Date): string {
  const x = /^\d{4}-\d{2}-\d{2}$/.test(String(d)) ? toDate(d) : shiftToIst(toDate(d));
  const dd = String(x.getUTCDate()).padStart(2, '0');
  const mm = String(x.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${x.getUTCFullYear()}`;
}

export function formatDateTimeIST(d: string | Date): string {
  const x = shiftToIst(toDate(d));
  const hh = String(x.getUTCHours()).padStart(2, '0');
  const mi = String(x.getUTCMinutes()).padStart(2, '0');
  return `${formatDateIST(d)} ${hh}:${mi}`;
}

/** Hour of day (0–23) in IST — used for quiet-hours rules. */
export function istHour(d: string | Date): number {
  return shiftToIst(toDate(d)).getUTCHours();
}

/** Indian digit grouping: 1234567.5 → "12,34,567.5" (PRD §13.7). */
export function formatIndianNumber(n: number, fractionDigits?: number): string {
  if (!Number.isFinite(n)) return '—';
  const sign = n < 0 ? '-' : '';
  const fixed = fractionDigits === undefined ? String(Math.abs(n)) : Math.abs(n).toFixed(fractionDigits);
  const [int, frac] = fixed.split('.') as [string, string | undefined];
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3;
  return sign + grouped + (frac ? `.${frac}` : '');
}
