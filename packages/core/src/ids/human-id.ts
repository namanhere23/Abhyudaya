import { verhoeffCheckDigit, verhoeffValidate } from './verhoeff';

/**
 * Permanent, human-readable identifiers (PRD FR-REG-02).
 *   Athlete: UPA-26-000123-7   Coach: UPC-26-00042-3   Institution: UPI-0007-5
 * The year is the year of first registration; the sequence comes from a database sequence that is never
 * reset or reused; the final digit is a Verhoeff check digit over all numeric parts.
 */

export const HUMAN_ID_KINDS = {
  athlete: { prefix: 'UPA', seqDigits: 6, hasYear: true },
  coach: { prefix: 'UPC', seqDigits: 5, hasYear: true },
  institution: { prefix: 'UPI', seqDigits: 4, hasYear: false },
} as const;
export type HumanIdKind = keyof typeof HUMAN_ID_KINDS;

export function formatHumanId(kind: HumanIdKind, seq: number, year?: number): string {
  const spec = HUMAN_ID_KINDS[kind];
  if (!Number.isInteger(seq) || seq < 1) throw new Error('sequence must be a positive integer');
  const seqStr = String(seq).padStart(spec.seqDigits, '0');
  if (seqStr.length > spec.seqDigits) throw new Error(`sequence ${seq} exceeds ${spec.seqDigits} digits`);
  const parts: string[] = [];
  if (spec.hasYear) {
    if (year === undefined) throw new Error(`${kind} IDs need a registration year`);
    parts.push(String(year % 100).padStart(2, '0'));
  }
  parts.push(seqStr);
  const check = verhoeffCheckDigit(parts.join(''));
  return [spec.prefix, ...parts, String(check)].join('-');
}

export interface ParsedHumanId {
  kind: HumanIdKind;
  year?: number;
  seq: number;
}

export function parseHumanId(id: string): ParsedHumanId | null {
  const clean = id.trim().toUpperCase();
  for (const [kind, spec] of Object.entries(HUMAN_ID_KINDS) as [HumanIdKind, (typeof HUMAN_ID_KINDS)[HumanIdKind]][]) {
    const re = spec.hasYear
      ? new RegExp(`^${spec.prefix}-(\\d{2})-(\\d{${spec.seqDigits}})-(\\d)$`)
      : new RegExp(`^${spec.prefix}-(\\d{${spec.seqDigits}})-(\\d)$`);
    const m = re.exec(clean);
    if (!m) continue;
    const digits = m.slice(1).join('');
    if (!verhoeffValidate(digits)) return null;
    return spec.hasYear ? { kind, year: Number(m[1]), seq: Number(m[2]) } : { kind, seq: Number(m[1]) };
  }
  return null;
}

export const isValidHumanId = (id: string): boolean => parseHumanId(id) !== null;
