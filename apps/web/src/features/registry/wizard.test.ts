import { describe, expect, it } from 'vitest';
import { consentPhones, emptyDraft, firstInvalid, toInput, validateStep, type AthleteDraft } from './wizard';

const TODAY = '2026-12-06';
const draft = (over: Partial<AthleteDraft> = {}): AthleteDraft => ({
  ...emptyDraft(),
  nameEn: 'Anjali Verma',
  dateOfBirth: '2012-04-09',
  sex: 'F',
  squadId: 'sq-1',
  guardians: [{ name: 'Ramesh Verma', relationship: 'father', phone: '98765 43210', isPrimary: true }],
  otpId: 'otp-1',
  otpCode: '123456',
  ...over,
});

describe('registration wizard rules', () => {
  it('asks for name, birth date and sex first', () => {
    expect(validateStep('person', emptyDraft(), TODAY)).toEqual({
      nameEn: 'required',
      dateOfBirth: 'required',
      sex: 'required',
    });
    expect(validateStep('person', draft({ dateOfBirth: '2027-01-01' }), TODAY)).toEqual({
      dateOfBirth: 'futureDate',
    });
    expect(validateStep('person', draft({ phone: '12345' }), TODAY)).toEqual({ phone: 'invalidPhone' });
    expect(validateStep('person', draft(), TODAY)).toEqual({});
  });

  it('needs a squad, or an institution and sport', () => {
    expect(validateStep('placement', draft({ squadId: '' }), TODAY)).toEqual({ squadId: 'chooseSquad' });
    expect(
      validateStep('placement', draft({ squadId: '', institutionId: 'i', sportId: 's' }), TODAY),
    ).toEqual({});
  });

  it('requires a guardian for a minor only, and checks each guardian row', () => {
    const none = [{ name: '', relationship: '', phone: '', isPrimary: true }];
    expect(validateStep('guardians', draft({ guardians: none }), TODAY)).toEqual({
      'guardians.0.name': 'guardianRequired',
    });
    expect(validateStep('guardians', draft({ guardians: none, dateOfBirth: '2000-01-01' }), TODAY)).toEqual(
      {},
    );
    expect(
      validateStep(
        'guardians',
        draft({ guardians: [{ name: 'X', relationship: '', phone: '99', isPrimary: true }] }),
        TODAY,
      ),
    ).toEqual({
      'guardians.0.relationship': 'required',
      'guardians.0.phone': 'invalidPhone',
    });
  });

  it('needs a sent and entered code when consent is recorded now, and nothing when deferred', () => {
    expect(validateStep('consent', draft({ otpId: '' }), TODAY)).toEqual({ otpCode: 'sendCode' });
    expect(validateStep('consent', draft({ otpCode: '12' }), TODAY)).toEqual({ otpCode: 'codeSixDigits' });
    expect(validateStep('consent', draft({ purposes: ['video'] }), TODAY)).toEqual({
      purposes: 'corePurpose',
    });
    expect(validateStep('consent', draft({ consentNow: false, otpId: '' }), TODAY)).toEqual({});
    expect(firstInvalid(draft(), TODAY)).toBeNull();
    expect(firstInvalid(draft({ sex: '' }), TODAY)).toBe('person');
  });

  it('offers the code to guardians, and to an adult athlete’s own phone', () => {
    expect(consentPhones(draft())).toEqual(['98765 43210']);
    expect(consentPhones(draft({ dateOfBirth: '2000-01-01', phone: '9123456780' }))).toEqual([
      '98765 43210',
      '9123456780',
    ]);
  });

  it('builds the API body with consent, placement and a duplicate override', () => {
    const body = toInput(
      draft({ nameHi: ' अंजलि वर्मा ', overrideReason: 'twins' }),
      { institutionId: 'i', sportId: 's', squadId: 'sq-1' },
      '2026-v1',
    );
    expect(body).toMatchObject({
      nameEn: 'Anjali Verma',
      nameHi: 'अंजलि वर्मा',
      phone: null,
      institutionId: 'i',
      squadId: 'sq-1',
      guardians: [{ name: 'Ramesh Verma', phone: '9876543210', isPrimary: true }],
      consent: {
        noticeVersion: '2026-v1',
        purposes: ['development_monitoring'],
        method: 'paper_guardian_otp',
        otpId: 'otp-1',
        otpCode: '123456',
      },
      duplicateOverride: { reasonCode: 'twins' },
    });
    expect(
      toInput(draft({ consentNow: false }), { institutionId: 'i', sportId: 's', squadId: null }, '2026-v1')
        .consent,
    ).toBeNull();
  });
});
