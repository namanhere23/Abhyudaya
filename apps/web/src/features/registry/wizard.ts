import { isMinor, phoneSchema, type AthleteInput, type ConsentPurpose, type Sex } from '@khel/core';

/** The registration wizard's steps (PRD FR-REG-01, §13.6 registration flow). */
export const STEPS = ['person', 'placement', 'guardians', 'consent'] as const;
export type Step = (typeof STEPS)[number];

export interface GuardianDraft {
  name: string;
  relationship: string;
  phone: string;
  isPrimary: boolean;
}

export interface AthleteDraft {
  nameEn: string;
  nameHi: string;
  dateOfBirth: string;
  sex: Sex | '';
  phone: string;
  email: string;
  squadId: string;
  institutionId: string;
  sportId: string;
  residential: boolean;
  enrolledOn: string;
  guardians: GuardianDraft[];
  consentNow: boolean;
  purposes: ConsentPurpose[];
  otpId: string;
  otpCode: string;
  overrideReason: string;
  overrideNote: string;
}

export const emptyDraft = (): AthleteDraft => ({
  nameEn: '',
  nameHi: '',
  dateOfBirth: '',
  sex: '',
  phone: '',
  email: '',
  squadId: '',
  institutionId: '',
  sportId: '',
  residential: false,
  enrolledOn: '',
  guardians: [{ name: '', relationship: '', phone: '', isPrimary: true }],
  consentNow: true,
  purposes: ['development_monitoring'],
  otpId: '',
  otpCode: '',
  overrideReason: '',
  overrideNote: '',
});

/** Errors are i18n keys under `registry.errors`, keyed by field (guardians as `guardians.0.phone`). */
export type StepErrors = Record<string, string>;

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const validPhone = (v: string) => phoneSchema.safeParse(v.replace(/[\s-]/g, '')).success;
const filledGuardians = (d: AthleteDraft) => d.guardians.filter((g) => g.name || g.phone || g.relationship);

export function validateStep(step: Step, d: AthleteDraft, today: string): StepErrors {
  const e: StepErrors = {};
  if (step === 'person') {
    if (!d.nameEn.trim()) e.nameEn = 'required';
    if (!d.dateOfBirth) e.dateOfBirth = 'required';
    else if (!isDate(d.dateOfBirth)) e.dateOfBirth = 'invalidDate';
    else if (d.dateOfBirth > today) e.dateOfBirth = 'futureDate';
    if (!d.sex) e.sex = 'required';
    if (d.phone && !validPhone(d.phone)) e.phone = 'invalidPhone';
    if (d.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email)) e.email = 'invalidEmail';
  }
  if (step === 'placement') {
    if (!d.squadId && (!d.institutionId || !d.sportId)) e.squadId = 'chooseSquad';
    if (d.enrolledOn && d.enrolledOn > today) e.enrolledOn = 'futureDate';
  }
  if (step === 'guardians') {
    const gs = filledGuardians(d);
    if (isDate(d.dateOfBirth) && isMinor(d.dateOfBirth) && gs.length === 0)
      e['guardians.0.name'] = 'guardianRequired';
    d.guardians.forEach((g, i) => {
      if (!g.name && !g.phone && !g.relationship) return;
      if (!g.name.trim()) e[`guardians.${i}.name`] = 'required';
      if (!g.relationship.trim()) e[`guardians.${i}.relationship`] = 'required';
      if (!validPhone(g.phone)) e[`guardians.${i}.phone`] = 'invalidPhone';
    });
  }
  if (step === 'consent' && d.consentNow) {
    if (!d.purposes.includes('development_monitoring')) e.purposes = 'corePurpose';
    if (!d.otpId) e.otpCode = 'sendCode';
    else if (!/^\d{6}$/.test(d.otpCode)) e.otpCode = 'codeSixDigits';
  }
  return e;
}

/** The first step with errors, or null when the whole draft is ready to submit. */
export function firstInvalid(d: AthleteDraft, today: string): Step | null {
  return STEPS.find((s) => Object.keys(validateStep(s, d, today)).length > 0) ?? null;
}

/** Phones a consent code may be sent to: the guardians', or the athlete's own for an adult. */
export function consentPhones(d: AthleteDraft): string[] {
  const phones = filledGuardians(d).map((g) => g.phone);
  if (d.phone && isDate(d.dateOfBirth) && !isMinor(d.dateOfBirth)) phones.push(d.phone);
  return [...new Set(phones.filter(validPhone))];
}

const blank = (v: string) => (v.trim() ? v.trim() : null);

/** The API body for POST /athletes. */
export function toInput(
  d: AthleteDraft,
  placement: { institutionId: string; sportId: string; squadId: string | null },
  noticeVersion: string | null,
): AthleteInput {
  const guardians = filledGuardians(d).map((g, i) => ({
    name: g.name.trim(),
    relationship: g.relationship.trim(),
    phone: g.phone.replace(/[\s-]/g, ''),
    isPrimary: i === 0,
  }));
  return {
    nameEn: d.nameEn.trim(),
    nameHi: blank(d.nameHi),
    dateOfBirth: d.dateOfBirth,
    sex: d.sex as Sex,
    phone: blank(d.phone.replace(/[\s-]/g, '')),
    email: blank(d.email),
    ...placement,
    residential: d.residential,
    ...(d.enrolledOn ? { enrolledOn: d.enrolledOn } : {}),
    guardians,
    consent:
      d.consentNow && noticeVersion
        ? {
            noticeVersion,
            purposes: d.purposes,
            method: 'paper_guardian_otp',
            otpId: d.otpId,
            otpCode: d.otpCode,
          }
        : null,
    ...(d.overrideReason
      ? {
          duplicateOverride: {
            reasonCode: d.overrideReason,
            ...(d.overrideNote.trim() ? { note: d.overrideNote.trim() } : {}),
          },
        }
      : {}),
  };
}
