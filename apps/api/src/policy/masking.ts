import type { PolicyService } from './service';
import type { AuthUser } from './types';

/**
 * Field-level rules (PRD §20.2): sensitive fields are returned only to roles holding the named
 * capability. Everyone else receives `null` and the field name in `maskedFields`.
 */
export const FIELD_RULES: Record<string, Record<string, string>> = {
  injury: { medicalNotes: 'medical.view' },
  wellness: { notes: 'medical.view' },
  athlete: { phone: 'athletes.manage', address: 'athletes.manage', aadhaarLast4: 'athletes.manage' },
  guardian: { phone: 'athletes.manage', altPhone: 'athletes.manage' },
  coachSummary: { development: 'coach_dev.view', categoryRationale: 'coach_dev.view' },
};

export type Masked<T> = T & { maskedFields?: string[] };

export interface MaskOptions {
  /** The caller is the data subject or their guardian: contact fields are their own. */
  selfAccess?: boolean;
}

const SELF_VISIBLE = new Set(['phone', 'address', 'altPhone']);

export async function maskFields<T extends Record<string, unknown>>(
  policy: PolicyService,
  user: AuthUser,
  entity: keyof typeof FIELD_RULES,
  row: T,
  opts: MaskOptions = {},
): Promise<Masked<T>> {
  const rules = FIELD_RULES[entity] ?? {};
  const out: Record<string, unknown> = { ...row };
  const masked: string[] = [];
  for (const [field, capability] of Object.entries(rules)) {
    if (!(field in out) || out[field] === null || out[field] === undefined) continue;
    if (opts.selfAccess && SELF_VISIBLE.has(field)) continue;
    if (await policy.ruleFor(user.role, capability)) continue;
    out[field] = null;
    masked.push(field);
  }
  return (masked.length ? { ...out, maskedFields: masked } : out) as Masked<T>;
}
