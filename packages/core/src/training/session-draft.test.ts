import { describe, expect, it } from 'vitest';
import {
  applyVoiceDraft,
  changedMarks,
  markForReason,
  rosterCounts,
  type SessionDraftState,
} from './session-draft';
import type { VoiceDraft } from './voice-parser';

const ROSTER = [
  { id: 'asha', canRecord: true },
  { id: 'ravi', canRecord: true },
  { id: 'mohit', canRecord: true },
  { id: 'noconsent', canRecord: false },
];
const empty: SessionDraftState = { actualMinutes: 90, squadRpe: 5, typeTags: ['technical'], marks: {} };
const draft = (over: Partial<VoiceDraft> = {}): VoiceDraft => ({
  minutes: null,
  rpe: null,
  typeTags: [],
  allPresent: false,
  presentCount: null,
  absentCount: null,
  marks: [],
  injuries: [],
  ambiguous: [],
  filled: [],
  ...over,
});

describe('markForReason', () => {
  it('uses a reason that is a status as the status, and records other reasons as leave', () => {
    expect(markForReason('sick')).toEqual({ status: 'sick', reason: null });
    expect(markForReason('exams')).toEqual({ status: 'leave', reason: 'exams' });
  });
});

describe('applyVoiceDraft', () => {
  it('fills what was said and marks everyone else present, skipping athletes without consent', () => {
    const r = applyVoiceDraft(
      empty,
      draft({
        minutes: 75,
        rpe: 7,
        typeTags: ['speed'],
        allPresent: true,
        marks: [{ athleteId: 'ravi', status: 'absent', reason: null, heard: 'Ravi absent' }],
      }),
      ROSTER,
    );
    expect(r.state).toMatchObject({ actualMinutes: 75, squadRpe: 7, typeTags: ['speed'] });
    expect(r.state.marks).toEqual({
      asha: { status: 'present', reason: null },
      ravi: { status: 'absent', reason: null },
      mohit: { status: 'present', reason: null },
    });
    expect(r.filled).toEqual(['minutes', 'rpe', 'typeTags', 'marks', 'allPresent']);
    expect(r.marked).toEqual(['ravi']);
  });

  it('keeps marks set by hand when the draft only says everyone was present', () => {
    const r = applyVoiceDraft(
      { ...empty, marks: { asha: { status: 'sick', reason: null } } },
      draft({ allPresent: true }),
      ROSTER,
    );
    expect(r.state.marks.asha).toEqual({ status: 'sick', reason: null });
    expect(r.state.actualMinutes).toBe(90);
  });

  it('reports a named athlete who cannot be recorded instead of marking them', () => {
    const r = applyVoiceDraft(
      empty,
      draft({ marks: [{ athleteId: 'noconsent', status: 'present', reason: null, heard: 'x' }] }),
      ROSTER,
    );
    expect(r.blocked).toEqual(['noconsent']);
    expect(r.state.marks).toEqual({});
    expect(r.filled).toEqual([]);
  });

  it('does not change the state it was given', () => {
    const before = structuredClone(empty);
    applyVoiceDraft(empty, draft({ minutes: 10, allPresent: true }), ROSTER);
    expect(empty).toEqual(before);
  });
});

describe('changedMarks and rosterCounts', () => {
  it('sends only new and changed marks', () => {
    const loaded = { asha: { status: 'present' as const, reason: null }, ravi: null };
    const current = {
      asha: { status: 'present' as const, reason: null },
      ravi: { status: 'leave' as const, reason: 'exams' },
    };
    expect(changedMarks(loaded, current)).toEqual([{ athleteId: 'ravi', status: 'leave', reason: 'exams' }]);
  });

  it('counts present, away and athletes still to mark (only those who can be recorded)', () => {
    expect(
      rosterCounts(
        { asha: { status: 'present', reason: null }, ravi: { status: 'sick', reason: null } },
        ROSTER,
      ),
    ).toEqual({
      present: 1,
      away: 1,
      unmarked: 1,
    });
  });
});
