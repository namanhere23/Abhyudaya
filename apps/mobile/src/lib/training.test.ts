import { describe, expect, it } from 'vitest';
import { applyVoiceDraft, parseVoiceLog, type SyncReferencePack } from '@khel/core';
import { codesOf, slotsOn, vocabularyFrom } from './training';

const rc = (category: string, code: string, labelEn: string, labelHi: string) => ({
  category,
  code,
  labelEn,
  labelHi,
});
const PACK: SyncReferencePack = {
  tests: [],
  batteries: [],
  norms: [],
  reasonCodes: [
    rc('absence_reason', 'sick', 'Sick', 'बीमार'),
    rc('absence_reason', 'exams', 'Exams', 'परीक्षा'),
    rc('session_type', 'technical', 'Technical', 'तकनीकी'),
    rc('session_type', 'speed', 'Speed', 'गति'),
    rc('body_area', 'ankle', 'Ankle', 'टखना'),
  ],
  settings: {
    'training.rpe_anchors': [
      [0, 'Rest', 'आराम'],
      [6, 'Hard', 'कठिन'],
    ],
  },
};

describe('offline voice vocabulary', () => {
  it('builds the parser vocabulary from the reference pack', () => {
    const v = vocabularyFrom(PACK);
    expect(v.sessionTypes.map((x) => x[0])).toEqual(['technical', 'speed']);
    expect(v.absenceReasons).toContainEqual(['exams', 'Exams', 'परीक्षा']);
    expect(v.rpeAnchors[1]).toEqual([6, 'Hard', 'कठिन']);
  });

  it('works with a pack stored before reason codes were added', () => {
    const old = { tests: [], settings: {} } as unknown as SyncReferencePack;
    expect(codesOf(old, 'session_type')).toEqual([]);
    expect(vocabularyFrom(old)).toEqual({
      sessionTypes: [],
      absenceReasons: [],
      bodyAreas: [],
      rpeAnchors: [],
    });
  });

  it('parses a Hinglish log on the phone and fills the form, keeping athletes without consent unmarked', () => {
    const roster = [
      { id: 'a1', nameEn: 'Ravi Kumar', nameHi: 'रवि कुमार', canRecord: true },
      { id: 'a2', nameEn: 'Kavya Singh', nameHi: 'काव्या सिंह', canRecord: true },
      { id: 'a3', nameEn: 'Mohit Yadav', nameHi: 'मोहित यादव', canRecord: false },
    ];
    const draft = parseVoiceLog(
      'aaj 60 minute speed, sab present, Kavya exams ki wajah se nahi aayi',
      roster,
      vocabularyFrom(PACK),
    );
    const { state, filled } = applyVoiceDraft(
      { actualMinutes: 90, squadRpe: 5, typeTags: [], marks: {} },
      draft,
      roster,
    );
    expect(state.actualMinutes).toBe(60);
    expect(state.typeTags).toEqual(['speed']);
    expect(state.marks).toEqual({
      a1: { status: 'present', reason: null },
      a2: { status: 'absent', reason: null }, // "nahi aayi": did not come
    });
    expect(filled).toContain('allPresent');
  });
});

describe('timetable slots', () => {
  it('lists a squad’s slots on the day, earliest first', () => {
    const timetable = [
      { weekday: 1, start: '16:30', minutes: 60 },
      { weekday: 1, start: '06:00', minutes: 90 },
      { weekday: 3, start: '06:00', minutes: 90 },
    ];
    expect(slotsOn(timetable, '2026-12-07').map((s) => s.start)).toEqual(['06:00', '16:30']); // a Monday
    expect(slotsOn(timetable, '2026-12-08')).toEqual([]);
    expect(slotsOn(undefined, '2026-12-07')).toEqual([]);
  });
});
