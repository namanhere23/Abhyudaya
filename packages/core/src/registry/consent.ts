import { CONSENT_PURPOSES, type ConsentPurpose } from '../codes';

export type ConsentStatus = 'none' | 'core' | 'full' | 'withdrawn';

/** The purpose without which only registration data may be kept (PRD FR-REG-08). */
export const CORE_PURPOSE: ConsentPurpose = 'development_monitoring';

export interface ConsentRecordLike {
  purposes: ConsentPurpose[];
  withdrawnPurposes: ConsentPurpose[];
  givenAt: Date | string;
  deletedAt?: Date | string | null;
}

/**
 * Purposes in force: the latest consent record replaces earlier ones (a new notice version means a new
 * consent), less anything withdrawn from it.
 */
export function activePurposes(records: ConsentRecordLike[]): ConsentPurpose[] {
  const live = records.filter((r) => !r.deletedAt);
  if (!live.length) return [];
  const latest = live.reduce((a, b) => (new Date(b.givenAt) > new Date(a.givenAt) ? b : a));
  const withdrawn = new Set(latest.withdrawnPurposes);
  return CONSENT_PURPOSES.filter((p) => latest.purposes.includes(p) && !withdrawn.has(p));
}

/** Summary status shown in lists and sent to devices. */
export function consentStatusOf(active: ConsentPurpose[], hasRecord: boolean): ConsentStatus {
  if (!hasRecord) return 'none';
  if (!active.includes(CORE_PURPOSE)) return 'withdrawn';
  return CONSENT_PURPOSES.every((p) => active.includes(p)) ? 'full' : 'core';
}

/**
 * Whether a purpose is in force for an athlete, from the purposes list synced to devices. Training,
 * attendance and tests need {@link CORE_PURPOSE}; the device checks this before recording so the server's
 * consent gate never has to reject a coach's offline work.
 */
export function allowsPurpose(
  purposes: readonly string[] | null | undefined,
  purpose: ConsentPurpose = CORE_PURPOSE,
): boolean {
  return !!purposes?.includes(purpose);
}
