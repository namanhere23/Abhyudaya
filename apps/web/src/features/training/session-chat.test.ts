import { describe, expect, it } from 'vitest';
import { applyVoiceDraft, parseVoiceLog } from '@khel/core';
import type { RosterEntry } from '@khel/api-client';
import {
  checkSpokenAttendance,
  emptyAttendance,
  nextQuestion,
  spokenSchedule,
  type ChatState,
} from './session-chat';

const vocab = { sessionTypes: [], absenceReasons: [], rpeAnchors: [], bodyAreas: [] };
const roster: RosterEntry[] = ['Ravi Kumar', 'Pooja Devi', 'Asha Verma'].map((name, i) => ({
  id: String(i),
  humanId: String(i),
  nameEn: name,
  nameHi: null,
  canRecord: i !== 2,
  onLeave: false,
  mark: null,
}));
const state: ChatState = {
  marks: {},
  actualMinutes: 90,
  squadRpe: 5,
  typeTags: [],
  sessionDate: '2026-12-09',
  startTime: '',
};

describe('coach attendance clarification', () => {
  it('keeps a headcount open even when the model also suggests a blanket mark', () => {
    const text = '2 athletes were present';
    const draft = parseVoiceLog(text, roster, vocab);
    draft.allPresent = true;
    checkSpokenAttendance(draft, text, roster, false);
    expect(draft.allPresent).toBe(false);
    expect(nextQuestion(state, new Set(), { ...emptyAttendance, present: 2 }, roster)).toBe('confirmAll');
    expect(nextQuestion(state, new Set(), { ...emptyAttendance, present: 1 }, roster)).toBe('attendance');
  });
  it('marks a clear group reply, preserves named exceptions and excludes athletes without consent', () => {
    for (const text of ['Everyone attended', 'सभी उपस्थित थे', 'all 2 players were present']) {
      const draft = parseVoiceLog(text, roster, vocab);
      checkSpokenAttendance(draft, text, roster, true);
      expect(Object.keys(applyVoiceDraft(state, draft, roster).state.marks)).toEqual(['0', '1']);
    }
    const text = 'Everyone was present except Ravi Kumar';
    const draft = parseVoiceLog(text, roster, vocab);
    checkSpokenAttendance(draft, text, roster, true);
    expect(applyVoiceDraft(state, draft, roster).state.marks).toMatchObject({
      '0': { status: 'absent' },
      '1': { status: 'present' },
    });
    expect(draft.ambiguous).toEqual([]);
    for (const unclear of [
      'Not everyone was present',
      'Everyone was present except Neel',
      'Was everyone present?',
    ]) {
      const d = parseVoiceLog(unclear, roster, vocab);
      checkSpokenAttendance(d, unclear, roster, true);
      expect(d.allPresent).toBe(false);
    }
  });
  it('requires clarification of a conflict or a missing field without accepting the form defaults', () => {
    const marked = {
      ...state,
      marks: {
        '0': { status: 'absent' as const, reason: null },
        '1': { status: 'present' as const, reason: null },
      },
    };
    expect(nextQuestion(marked, new Set(), { ...emptyAttendance, groupConflict: ['0'] }, roster)).toBe(
      'groupConflict',
    );
    expect(nextQuestion(marked, new Set(), { ...emptyAttendance, present: 2 }, roster)).toBe('countConflict');
    expect(nextQuestion(marked, new Set(), emptyAttendance, roster)).toBe('minutes');
    expect(parseVoiceLog('seven', [], vocab, 'rpe').rpe).toBe(7);
    expect(parseVoiceLog('सात', [], vocab, 'rpe').rpe).toBe(7);
    expect(parseVoiceLog('seven', [], vocab).rpe).toBeNull();
  });
  it('accepts explicit session dates and start times and leaves invalid or unrelated times open', () => {
    expect(spokenSchedule('04-12-2026, started at 6:20 pm', state.sessionDate)).toEqual({
      sessionDate: '2026-12-04',
      startTime: '18:20',
    });
    expect(spokenSchedule('०६:३०', state.sessionDate)).toEqual({ startTime: '06:30' });
    expect(spokenSchedule('31-02-2026; finished at 09:00', state.sessionDate)).toEqual({});
  });
});
