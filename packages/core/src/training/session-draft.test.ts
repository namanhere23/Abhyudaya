import { describe, expect, it } from 'vitest';
import {
  applyVoiceDraft,
  changedMarks,
  markForReason,
  marksToSave,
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
  it('leaves candidates for an ambiguous exception unmarked when everyone else was present', () => {
    const { state } = applyVoiceDraft(
      empty,
      draft({
        allPresent: true,
        ambiguous: [{ heard: 'unclear name', athleteIds: ['asha', 'ravi'] }],
      }),
      ROSTER,
    );
    expect(Object.keys(state.marks)).toEqual(['mohit']);
  });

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

describe('marks to save with per-athlete effort (FR-TRN-03 pass-around, P21-T03)', () => {
  const present = { status: 'present' as const, reason: null };
  const loaded = { asha: { ...present, rpe: 7 }, ravi: { ...present, rpe: null } };

  it('sends only marks whose status, reason or own effort changed', () => {
    const out = marksToSave(loaded, { asha: present, ravi: present }, { asha: 7, ravi: 8 }, 5);
    expect(out).toEqual([{ athleteId: 'ravi', status: 'present', reason: null, rpe: 8 }]);
  });

  it('stores an effort equal to the squad effort as none, and clears a removed one', () => {
    const out = marksToSave(loaded, { asha: present, ravi: present }, { asha: 5, ravi: 5 }, 5);
    expect(out).toEqual([{ athleteId: 'asha', status: 'present', reason: null, rpe: null }]);
  });

  it('never gives an absent athlete an effort', () => {
    const out = marksToSave({}, { mohit: { status: 'absent', reason: null } }, { mohit: 9 }, 5);
    expect(out).toEqual([{ athleteId: 'mohit', status: 'absent', reason: null, rpe: null }]);
  });

  it('keeps the old behaviour when no per-athlete effort is given', () => {
    expect(marksToSave({}, { ravi: present }, {}, 5)).toEqual([
      { athleteId: 'ravi', status: 'present', reason: null, rpe: null },
    ]);
  });
});
