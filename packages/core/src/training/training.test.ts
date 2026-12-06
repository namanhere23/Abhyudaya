import { describe, expect, it } from 'vitest';
import {
  absenceFlag,
  absenceStreak,
  attendanceRate,
  summarizeAttendance,
  type DatedMark,
} from './attendance';
import { athleteSessionLoad, weekStart, weeklyLoad } from './load';
import { entryAgeDays, isFutureSession, istToday, needsApproval } from './late-entry';
import { wellnessRedFlags, wellnessTotal } from './wellness';

const m = (sessionDate: string, status: DatedMark['status']): DatedMark => ({ sessionDate, status });

describe('absence streaks and attendance rate (FR-TRN-05)', () => {
  it('counts unexcused absences back from the latest session; excused ones neither count nor break it', () => {
    const marks = [
      m('2026-12-01', 'present'),
      m('2026-12-02', 'absent'),
      m('2026-12-03', 'sick'),
      m('2026-12-04', 'unexplained'),
      m('2026-12-05', 'absent'),
    ];
    expect(absenceStreak(marks)).toBe(3);
    expect(absenceStreak([...marks, m('2026-12-06', 'present')])).toBe(0);
    expect(absenceStreak([...marks, m('2026-12-06', 'competition')])).toBe(0);
    expect(absenceStreak([])).toBe(0);
  });

  it('rates attended against unexcused absences only', () => {
    expect(
      attendanceRate([m('a', 'present'), m('b', 'absent'), m('c', 'leave'), m('d', 'competition')]),
    ).toBeCloseTo(2 / 3);
    expect(attendanceRate([m('a', 'sick')])).toBeNull();
  });

  it('flags a streak first, then a low four-week rate, using the alert rule thresholds', () => {
    const rule = { streak: 3, rate4wMin: 0.6 };
    const streak = summarizeAttendance([
      m('1', 'present'),
      m('2', 'absent'),
      m('3', 'absent'),
      m('4', 'absent'),
    ]);
    expect(streak).toMatchObject({
      sessions: 4,
      attended: 1,
      streak: 3,
      byStatus: { present: 1, absent: 3 },
    });
    expect(absenceFlag(streak, rule)).toBe('streak');
    const rate = summarizeAttendance([
      m('1', 'absent'),
      m('2', 'present'),
      m('3', 'absent'),
      m('4', 'present'),
      m('5', 'absent'),
      m('6', 'present'),
    ]);
    expect(absenceFlag(rate, rule)).toBe('rate');
    expect(
      absenceFlag(summarizeAttendance([m('1', 'present'), m('2', 'present'), m('3', 'absent')]), rule),
    ).toBeNull();
  });
});

describe('load (FR-TRN-03)', () => {
  it('groups by ISO week (Monday start) and keeps empty weeks', () => {
    expect(weekStart('2026-12-06')).toBe('2026-11-30'); // Sunday
    expect(weekStart('2026-11-30')).toBe('2026-11-30'); // Monday
    const pts = weeklyLoad(
      [
        { sessionDate: '2026-12-01', load: 450 },
        { sessionDate: '2026-12-03', load: 300.5 },
        { sessionDate: '2026-11-17', load: 200 },
        { sessionDate: '2026-10-01', load: 999 },
      ],
      3,
      '2026-12-06',
    );
    expect(pts).toEqual([
      { weekStart: '2026-11-16', load: 200, sessions: 1 },
      { weekStart: '2026-11-23', load: 0, sessions: 0 },
      { weekStart: '2026-11-30', load: 750.5, sessions: 2 },
    ]);
  });

  it('gives an athlete their own RPE when recorded, and no load when not at the session', () => {
    const session = { squadRpe: 6, actualMinutes: 90 };
    expect(athleteSessionLoad({ status: 'present' }, session)).toBe(540);
    expect(athleteSessionLoad({ status: 'present', rpe: 8 }, session)).toBe(720);
    expect(athleteSessionLoad({ status: 'sick' }, session)).toBe(0);
  });
});

describe('late entries (FR-TRN-04)', () => {
  it('accepts day 7 and sends day 8 for approval', () => {
    expect(entryAgeDays('2026-11-29', '2026-12-06')).toBe(7);
    expect(needsApproval('2026-11-29', '2026-12-06', 7)).toBe(false);
    expect(needsApproval('2026-11-28', '2026-12-06', 7)).toBe(true);
    expect(needsApproval('2026-12-06', '2026-12-06', 0)).toBe(false);
  });

  it('refuses future sessions and goes by the date in India', () => {
    expect(isFutureSession('2026-12-07', '2026-12-06')).toBe(true);
    expect(isFutureSession('2026-12-06', '2026-12-06')).toBe(false);
    expect(istToday(new Date('2026-12-06T19:00:00Z'))).toBe('2026-12-07'); // 00:30 IST
    expect(istToday(new Date('2026-12-06T18:00:00Z'))).toBe('2026-12-06'); // 23:30 IST
  });
});

describe('wellness red flag (FR-TRN-07)', () => {
  const rule = { anyItemAtMost: 1, sumAtMost: 12 };
  it('flags any item at the floor, and a low total', () => {
    const ok = { sleep: 4, fatigue: 3, soreness: 3, stress: 4, mood: 4 };
    expect(wellnessTotal(ok)).toBe(18);
    expect(wellnessRedFlags(ok, rule)).toEqual([]);
    expect(wellnessRedFlags({ ...ok, sleep: 1 }, rule)).toEqual(['sleep']);
    expect(wellnessRedFlags({ sleep: 2, fatigue: 2, soreness: 3, stress: 2, mood: 3 }, rule)).toEqual([
      'total',
    ]);
  });
});
