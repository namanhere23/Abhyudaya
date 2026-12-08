import { ATTENDANCE_STATUSES, type AttendanceStatus } from '../codes';
import type { VoiceDraft } from './voice-parser';

/**
 * Session entry state shared by the web console and the mobile app: the form a coach edits, how a spoken
 * draft fills it, and which marks changed since the session was loaded.
 */
export interface MarkState {
  status: AttendanceStatus;
  reason: string | null;
}

export interface SessionDraftState {
  actualMinutes: number;
  squadRpe: number;
  typeTags: string[];
  /** Marks by athlete id; an athlete without an entry is not marked yet. */
  marks: Record<string, MarkState>;
}

export interface DraftRosterEntry {
  id: string;
  /** Consent allows recording this athlete (attendance needs development-monitoring consent). */
  canRecord: boolean;
}

/** An absence reason code becomes that status when it is one (sick, injured…), otherwise leave with the reason. */
export function markForReason(code: string): MarkState {
  return (ATTENDANCE_STATUSES as readonly string[]).includes(code)
    ? { status: code as AttendanceStatus, reason: null }
    : { status: 'leave', reason: code };
}

export type FilledField = 'minutes' | 'rpe' | 'typeTags' | 'allPresent' | 'marks';

export interface AppliedDraft {
  state: SessionDraftState;
  filled: FilledField[];
  /** Athletes the transcript named who cannot be recorded (no consent); left unmarked. */
  blocked: string[];
  /** Athletes the transcript marked. */
  marked: string[];
}

/**
 * Applies a spoken draft to the form. What the draft says replaces the form's value; "everyone present"
 * marks only athletes nobody has marked yet, so marks the coach already set by hand are kept. Nothing
 * is saved: the coach reviews the result.
 */
export function applyVoiceDraft(
  state: SessionDraftState,
  draft: VoiceDraft,
  roster: readonly DraftRosterEntry[],
): AppliedDraft {
  const recordable = new Set(roster.filter((r) => r.canRecord).map((r) => r.id));
  const next: SessionDraftState = { ...state, typeTags: [...state.typeTags], marks: { ...state.marks } };
  const filled: FilledField[] = [];
  const blocked: string[] = [];
  const marked: string[] = [];
  if (draft.minutes !== null) {
    next.actualMinutes = draft.minutes;
    filled.push('minutes');
  }
  if (draft.rpe !== null) {
    next.squadRpe = draft.rpe;
    filled.push('rpe');
  }
  if (draft.typeTags.length) {
    next.typeTags = [...draft.typeTags];
    filled.push('typeTags');
  }
  for (const m of draft.marks) {
    if (!recordable.has(m.athleteId)) {
      if (roster.some((r) => r.id === m.athleteId)) blocked.push(m.athleteId);
      continue;
    }
    next.marks[m.athleteId] = { status: m.status, reason: m.reason };
    marked.push(m.athleteId);
  }
  if (marked.length) filled.push('marks');
  if (draft.allPresent) {
    const unresolved = new Set(draft.ambiguous.flatMap((name) => name.athleteIds));
    for (const id of recordable)
      if (!next.marks[id] && !unresolved.has(id)) next.marks[id] = { status: 'present', reason: null };
    filled.push('allPresent');
  }
  return { state: next, filled, blocked, marked };
}

/** Marks to send: those that differ from what the server had when the session was loaded. */
export function changedMarks(
  loaded: Readonly<Record<string, MarkState | null | undefined>>,
  current: Readonly<Record<string, MarkState>>,
): ({ athleteId: string } & MarkState)[] {
  return Object.entries(current)
    .filter(([id, m]) => {
      const was = loaded[id];
      return !was || was.status !== m.status || (was.reason ?? null) !== (m.reason ?? null);
    })
    .map(([athleteId, m]) => ({ athleteId, status: m.status, reason: m.reason ?? null }));
}

/**
 * The marks to save when efforts may be given per athlete (FR-TRN-03 "pass-around" mode). A mark is sent
 * when its status, reason or own effort changed. Only athletes present carry an effort, and an effort equal
 * to the squad's is stored as none, so the athlete follows the squad effort if it is edited later.
 */
export function marksToSave(
  loaded: Readonly<Record<string, (MarkState & { rpe?: number | null }) | null | undefined>>,
  current: Readonly<Record<string, MarkState>>,
  efforts: Readonly<Record<string, number | null | undefined>>,
  squadRpe: number,
): ({ athleteId: string; rpe: number | null } & MarkState)[] {
  const own = (id: string, m: MarkState): number | null => {
    const e = efforts[id];
    return m.status === 'present' && e !== null && e !== undefined && e !== squadRpe ? e : null;
  };
  return Object.entries(current)
    .filter(([id, m]) => {
      const was = loaded[id];
      return (
        !was ||
        was.status !== m.status ||
        (was.reason ?? null) !== (m.reason ?? null) ||
        (was.rpe ?? null) !== own(id, m)
      );
    })
    .map(([athleteId, m]) => ({
      athleteId,
      status: m.status,
      reason: m.reason ?? null,
      rpe: own(athleteId, m),
    }));
}

/** Present / away / not marked across the recordable roster. */
export function rosterCounts(
  marks: Readonly<Record<string, MarkState>>,
  roster: readonly DraftRosterEntry[],
): { present: number; away: number; unmarked: number } {
  let present = 0;
  let away = 0;
  let unmarked = 0;
  for (const r of roster) {
    const m = marks[r.id];
    if (!m) {
      if (r.canRecord) unmarked++;
    } else if (m.status === 'present') present++;
    else away++;
  }
  return { present, away, unmarked };
}
