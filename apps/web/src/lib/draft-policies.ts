import { ATTENDANCE_STATUSES } from '@khel/core';
import type { SessionFormValues } from '../features/training/SessionForm';
import { emptyDraft, type AthleteDraft } from '../features/registry/wizard';

/** Explicit allowlist: attendance identifiers/status and numeric session fields, never free-text notes. */
export function sessionDraft(value: SessionFormValues): SessionFormValues {
  return {
    sessionDate: value.sessionDate,
    startTime: value.startTime,
    actualMinutes: value.actualMinutes,
    squadRpe: value.squadRpe,
    typeTags: [...value.typeTags],
    notes: '',
    marks: Object.fromEntries(
      Object.entries(value.marks).map(([id, m]) => [id, { status: m.status, reason: m.reason }]),
    ),
    efforts: value.efforts ? { ...value.efforts } : {},
  };
}
/** Placement may be restored; personal, guardian, duplicate override and OTP data must be re-entered. */
export function registrationDraft(value: AthleteDraft): AthleteDraft {
  return {
    ...emptyDraft(),
    squadId: value.squadId,
    institutionId: value.institutionId,
    sportId: value.sportId,
    residential: value.residential,
    enrolledOn: value.enrolledOn,
  };
}

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
export function isSessionDraft(value: unknown): value is SessionFormValues {
  if (
    !record(value) ||
    typeof value.sessionDate !== 'string' ||
    typeof value.startTime !== 'string' ||
    typeof value.actualMinutes !== 'number' ||
    !Number.isFinite(value.actualMinutes) ||
    typeof value.squadRpe !== 'number' ||
    !Number.isFinite(value.squadRpe) ||
    !strings(value.typeTags) ||
    value.notes !== '' ||
    !record(value.marks) ||
    !record(value.efforts)
  )
    return false;
  return (
    Object.values(value.marks).every(
      (m) =>
        record(m) &&
        typeof m.status === 'string' &&
        (ATTENDANCE_STATUSES as readonly string[]).includes(m.status) &&
        (m.reason === null || typeof m.reason === 'string'),
    ) &&
    Object.values(value.efforts).every((n) => n === null || (typeof n === 'number' && Number.isFinite(n)))
  );
}
export function isRegistrationDraft(value: unknown): value is AthleteDraft {
  if (!record(value)) return false;
  const textKeys = ['squadId', 'institutionId', 'sportId', 'enrolledOn'];
  if (!textKeys.every((k) => typeof value[k] === 'string') || typeof value.residential !== 'boolean')
    return false;
  // Enforce the redaction policy on reads too; reject old/hand-edited payloads containing sensitive fields.
  const safe = registrationDraft(value as unknown as AthleteDraft);
  return JSON.stringify(value) === JSON.stringify(safe);
}
