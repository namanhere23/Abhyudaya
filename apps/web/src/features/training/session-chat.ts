import { resolveSpokenName, rosterCounts, type SessionDraftState, type VoiceDraft } from '@khel/core';
import type { RosterEntry } from '@khel/api-client';

export type ChatField = 'minutes' | 'rpe' | 'type' | 'date' | 'start';
export type ChatState = SessionDraftState & { sessionDate: string; startTime: string };
export type Schedule = Partial<Pick<ChatState, 'sessionDate' | 'startTime'>>;
export interface AttendanceNotes {
  ambiguous: VoiceDraft['ambiguous'];
  present: number | null;
  absent: number | null;
  groupConflict: string[];
  leaveUnmarked?: boolean;
}
export const emptyAttendance: AttendanceNotes = {
  ambiguous: [],
  present: null,
  absent: null,
  groupConflict: [],
};
export type QuestionKind =
  ChatField | 'attendance' | 'confirmAll' | 'countConflict' | 'groupConflict' | 'name';

export function nextQuestion(
  state: ChatState,
  known: ReadonlySet<ChatField>,
  notes: AttendanceNotes,
  roster: RosterEntry[],
): QuestionKind | null {
  if (notes.ambiguous.length) return 'name';
  if (notes.groupConflict.some((id) => state.marks[id] && state.marks[id]!.status !== 'present'))
    return 'groupConflict';
  const counts = rosterCounts(
    state.marks,
    roster.filter((r) => r.canRecord),
  );
  const total = counts.present + counts.away + counts.unmarked;
  if (counts.unmarked && !notes.leaveUnmarked) {
    if (notes.present === total && !counts.away && !notes.absent) return 'confirmAll';
    return 'attendance';
  }
  if (
    (notes.present !== null && notes.present !== counts.present) ||
    (notes.absent !== null && notes.absent !== counts.away)
  )
    return 'countConflict';
  for (const field of ['minutes', 'rpe', 'type', 'date', 'start'] as const)
    if (!known.has(field)) return field;
  return null;
}

/** Only unambiguous calendar dates and clock times enter the form. Other wording can be clarified. */
export function spokenSchedule(input: string, today: string): Schedule {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/[०-९]/g, (char) => String(char.charCodeAt(0) - 0x966));
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const indian = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{4})\b/);
  const date =
    iso?.[0] ??
    (indian ? [indian[3], indian[2]!.padStart(2, '0'), indian[1]!.padStart(2, '0')].join('-') : null);
  const result: Schedule = {};
  if (date) {
    const parsed = new Date(date + 'T00:00:00Z');
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date + 'T'))
      result.sessionDate = date;
  } else if (/\btoday\b|\baaj\b|आज/u.test(text)) result.sessionDate = today;
  else if (/\byesterday\b|बीते कल/u.test(text)) {
    const previous = new Date(today + 'T00:00:00Z');
    previous.setUTCDate(previous.getUTCDate() - 1);
    result.sessionDate = previous.toISOString().slice(0, 10);
  }
  const clock =
    text.match(/\b(\d{1,2}):(\d{2})(?:\s*([ap])\.?m\.?)?\b/i) ??
    text.match(/\b(\d{1,2})()\s*([ap])\.?m\.?\b/i);
  // A finishing time or a drill interval is not the session start. A standalone clock is
  // also accepted when the coach answers the date/time question directly.
  if (
    clock &&
    (text === clock[0] ||
      /(?:start(?:ed|ing)?(?:\s+time)?|began|shuru|शुरू|शुरुआत)\s*(?:at|was|हुई|हुआ|:)?\s*$/iu.test(
        text.slice(0, clock.index),
      ) ||
      /^\s*(?:baje\s+shuru|बजे\s+शुरू)/iu.test(text.slice((clock.index ?? 0) + clock[0].length)))
  ) {
    let hour = Number(clock[1]);
    const minute = Number(clock[2]);
    if (minute < 60 && hour <= (clock[3] ? 12 : 23) && (!clock[3] || hour >= 1)) {
      if (clock[3]) hour = (hour % 12) + (clock[3] === 'p' ? 12 : 0);
      result.startTime = String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0');
    }
  }
  return result;
}

/** A group declaration can be applied even when the provider returned just the headcount.
 * Match only unconditional attendance clauses. Named exceptions are handled by the parsed draft. */
export function explicitGroup(text: string) {
  if (
    /\b(?:absent|except|but|missing|not|maybe|if|nahi|nahin|shayad|most)\b|नहीं|शायद|छोड़|अनुपस्थित|गैरहाज़िर/iu.test(
      text,
    ) ||
    text.includes('?')
  )
    return false;
  const english =
    /^(?:mark\s+)?(?:all|everyone|everybody|the rest|the remaining)(?:\s+\d+)?(?:\s+(?:of them|the athletes|athletes|players|students|else))?(?:\s+(?:were|was|is|are))?\s+(?:present|here|there|attended|came)$/iu;
  const hinglish =
    /^(?:baaki\s+|baki\s+)?(?:sab|sabhi)(?:\s+(?:khiladi|bachche|log))?\s+(?:present|aaye|hazir|upasthit)(?:\s+(?:the|hain|hai))?$/iu;
  const hindi = /^(?:बाकी\s+)?(?:सब|सभी)(?:\s+खिलाड़ी)?\s+(?:उपस्थित|हाज़िर|आए|प्रेजेंट)(?:\s+(?:थे|हैं))?$/u;
  return text
    .split(/[.!;।,\n]/)
    .some((clause) => [english, hinglish, hindi].some((pattern) => pattern.test(clause.trim())));
}

/** On the rules fallback, a named exception belongs to the away group even when the
 * opening clause said "present". Unknown exceptions need a name before any blanket mark. */
export function checkSpokenAttendance(
  draft: VoiceDraft,
  text: string,
  roster: RosterEntry[],
  fromRules: boolean,
) {
  if (
    draft.presentCount !== null &&
    !/\b(?:all|everyone|everybody|every|whole|entire|sab|sabhi|saare|sare|remaining|rest)\b|सब|सभी|सारे|पूरी|बाकी/iu.test(
      text,
    )
  ) {
    draft.allPresent = false;
  }
  if (
    /(?:\b(?:not|maybe|perhaps|if)\s+(?:all|everyone|everybody)\b|\b(?:sab|sabhi)\s+(?:nahi|nahin)\b|(?:सभी|सब)\s+नहीं)/iu.test(
      text,
    ) ||
    text.includes('?')
  ) {
    draft.allPresent = false;
    return;
  }
  if (explicitGroup(text) && !draft.ambiguous.length) draft.allPresent = true;
  if (!fromRules) {
    if (
      /\b(?:except|all but|apart from|chhodkar)\b|छोड़कर/iu.test(text) &&
      !draft.marks.some((mark) => mark.status !== 'present') &&
      !draft.ambiguous.length
    )
      draft.allPresent = false;
    return;
  }
  const clause = text.split(/[.;!।\n]/).find((part) => /\b(?:except|apart from)\b/i.test(part));
  if (!clause) return;
  const [group, rest] = clause.split(/\b(?:except|apart from)\b/i);
  if (!group || !rest) return;
  const suffix = /\s+(?:was|were|is|are)\s+present\s*$/i;
  if (
    !explicitGroup(group.replace(/^.*,/, '').trim()) &&
    !(/^\s*(?:everyone|all|everybody)\s*$/i.test(group) && suffix.test(rest))
  ) {
    draft.allPresent = false;
    return;
  }
  const exception = rest.replace(suffix, '').trim();
  draft.allPresent = true;
  draft.marks = draft.marks.filter((m) => m.status !== 'present' || !clause.includes(m.heard));
  for (const phrase of exception.split(/\s*(?:,|\band\b|\baur\b| और )\s*/i).filter(Boolean)) {
    const name = phrase.replace(/\s+(?:(?:was|is)\s+)?(?:absent|away)\s*$/i, '').trim();
    const ids = resolveSpokenName(name, roster);
    if (ids.length === 1) {
      const existing = draft.marks.find((mark) => mark.athleteId === ids[0]);
      if (existing?.status === 'present') existing.status = 'absent';
      else if (!existing)
        draft.marks.push({ athleteId: ids[0]!, status: 'absent', reason: null, heard: phrase });
    } else {
      if (!ids.length) draft.allPresent = false;
      draft.ambiguous = draft.ambiguous.filter((entry) => !entry.heard.includes(name));
      draft.ambiguous.push({ heard: name, athleteIds: ids, status: 'absent' });
    }
  }
}
