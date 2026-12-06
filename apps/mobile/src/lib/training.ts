import type { Labelled, ReferenceReasonCode, SyncReferencePack, VoiceVocabulary } from '@khel/core';

/** Codes of one category from the reference pack, in display order (empty until a pack with codes arrives). */
export function codesOf(reference: SyncReferencePack | null, category: string): ReferenceReasonCode[] {
  return (reference?.reasonCodes ?? []).filter((r) => r.category === category);
}

const labelled = (rows: ReferenceReasonCode[]): Labelled[] =>
  rows.map((r) => [r.code, r.labelEn, r.labelHi] as const);

/**
 * The voice parser's vocabulary from what the phone holds offline: reason codes from the reference pack and
 * effort anchors from its settings. The same parser runs on the server, so a draft reads the same either way.
 */
export function vocabularyFrom(reference: SyncReferencePack | null): VoiceVocabulary {
  const anchors =
    (reference?.settings['training.rpe_anchors'] as [number, string, string][] | undefined) ?? [];
  return {
    sessionTypes: labelled(codesOf(reference, 'session_type')),
    absenceReasons: labelled(codesOf(reference, 'absence_reason')),
    bodyAreas: labelled(codesOf(reference, 'body_area')),
    rpeAnchors: anchors,
  };
}

export interface TimetableSlot {
  weekday: number;
  start: string;
  minutes: number;
}

/** A squad's timetabled slots on a date (weekday 0 = Sunday, as on the server), earliest first. */
export function slotsOn(timetable: readonly TimetableSlot[] | undefined, date: string): TimetableSlot[] {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return (timetable ?? [])
    .filter((s) => s.weekday === weekday)
    .sort((a, b) => a.start.localeCompare(b.start));
}
