import { beforeEach, describe, expect, it } from 'vitest';
import { sessionDraft, registrationDraft, isSessionDraft, isRegistrationDraft } from './draft-policies';
import { emptyDraft } from '../features/registry/wizard';
import { readDraft, writeDraft, removeDraft, DRAFT_PREFIX } from './draft-recovery';

beforeEach(() => sessionStorage.clear());
const isMinutes = (v: unknown): v is { actualMinutes: number } =>
  !!v && typeof v === 'object' && 'actualMinutes' in v && typeof v.actualMinutes === 'number';
describe('tab-local recovery policies', () => {
  it('rejects expired, unknown-version and malformed stored drafts', () => {
    for (const envelope of [
      { version: 1, expiresAt: Date.now() - 1, value: { actualMinutes: 50 } },
      { version: 2, expiresAt: Date.now() + 1000, value: { actualMinutes: 50 } },
      { version: 1, expiresAt: Date.now() + 1000, value: { actualMinutes: 'bad' } },
    ]) {
      sessionStorage.setItem(DRAFT_PREFIX + 'old', JSON.stringify(envelope));
      expect(readDraft('old', isMinutes)).toBeNull();
      expect(sessionStorage.getItem(DRAFT_PREFIX + 'old')).toBeNull();
    }
    expect(isSessionDraft({ marks: [], notes: 'private' })).toBe(false);
    expect(isRegistrationDraft({ ...emptyDraft(), otpCode: '123456' })).toBe(false);
    sessionStorage.setItem(DRAFT_PREFIX + 'malformed', '{broken');
    expect(readDraft('malformed', isMinutes)).toBeNull();
    expect(sessionStorage.getItem(DRAFT_PREFIX + 'malformed')).toBeNull();
  });
  it('retains only registration placement, never identity, contact, OTP or override data', () => {
    const draft = {
      ...emptyDraft(),
      nameEn: 'Asha',
      dateOfBirth: '2012-01-01',
      phone: '9999999999',
      otpCode: '123456',
      otpId: 'otp',
      overrideNote: 'private',
      squadId: 'squad',
      guardians: [{ name: 'Guardian', phone: '8888888888', relationship: 'parent', isPrimary: true }],
    };
    const safe = registrationDraft(draft);
    expect(safe.squadId).toBe('squad');
    expect(JSON.stringify(safe)).not.toMatch(/Asha|2012|999999|123456|888888|private/);
    expect(safe.otpId).toBe('');
  });
  it('keeps attendance and numeric fields, excluding free-text notes', () => {
    const safe = sessionDraft({
      sessionDate: '2026-12-08',
      startTime: '06:00',
      actualMinutes: 60,
      squadRpe: 5,
      typeTags: ['training'],
      notes: 'medical/private detail',
      marks: { athlete: { status: 'present', reason: null } },
      efforts: { athlete: 4 },
    });
    expect(safe.notes).toBe('');
    expect(safe.marks.athlete?.status).toBe('present');
    expect(safe.efforts?.athlete).toBe(4);
  });
  it('scopes recovery to identity, position and entity version, with explicit clearing', () => {
    writeDraft('user-a:position-a:session-1:v1', { actualMinutes: 50 });
    expect(readDraft('user-b:position-a:session-1:v1', isMinutes)).toBeNull();
    expect(readDraft('user-a:position-b:session-1:v1', isMinutes)).toBeNull();
    expect(readDraft('user-a:position-a:session-1:v2', isMinutes)).toBeNull();
    expect(readDraft('user-a:position-a:session-1:v1', isMinutes)).toEqual({ actualMinutes: 50 });
    removeDraft('user-a:position-a:session-1:v1');
    expect(readDraft('user-a:position-a:session-1:v1', isMinutes)).toBeNull();
  });
});
