import { TOKEN_RE } from './pseudonymise';

/**
 * Grounding check (FR-NAR-02): every number in a drafted text must come from the facts it was written from.
 * A share in the facts (0.82) may appear as a percentage (82, 82.0); any figure may appear rounded to the
 * decimals the text uses, without its sign ("fell by 5"), with Indian grouping or in Devanagari digits.
 */

const DEVANAGARI = '०१२३४५६७८९';

export interface TextNumber {
  value: number;
  decimals: number;
  raw: string;
}

/** The numbers written in a text, in order. Tokens such as `[COACH_B]` are ignored. */
export function numbersIn(text: string): TextNumber[] {
  const ascii = text.replace(TOKEN_RE, ' ').replace(/[०-९]/g, (d) => String(DEVANAGARI.indexOf(d)));
  const out: TextNumber[] = [];
  for (const m of ascii.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const raw = m[0].replace(/,+$/, '');
    const plain = raw.replace(/,/g, '');
    const decimals = plain.includes('.') ? plain.split('.')[1]!.length : 0;
    out.push({ value: Number(plain), decimals, raw });
  }
  return out;
}

/** Every number found in a facts value: numbers themselves and numbers inside strings (dates, keys). */
export function factNumbers(facts: unknown): number[] {
  const out: number[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'number' && Number.isFinite(v)) out.push(v);
    else if (typeof v === 'string') for (const n of numbersIn(v)) out.push(n.value);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(facts);
  return out;
}

const roundTo = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

function matches(t: TextNumber, f: number): boolean {
  const candidates = [Math.abs(f)];
  if (Math.abs(f) <= 1) candidates.push(Math.abs(f) * 100);
  return candidates.some((c) => roundTo(c, t.decimals) === t.value);
}

export interface GroundingResult {
  grounded: boolean;
  /** Numbers in the text that no fact supports. */
  unsupported: string[];
}

export function checkGrounding(text: string, facts: unknown): GroundingResult {
  const known = factNumbers(facts);
  const unsupported = numbersIn(text)
    .filter((t) => !known.some((f) => matches(t, f)))
    .map((t) => t.raw);
  return { grounded: unsupported.length === 0, unsupported };
}
