import { describe, expect, it } from 'vitest';
import { athleteInputSchema, coachInputSchema } from './registry';

const base = {
  nameEn: 'Asha Verma',
  nameHi: 'आशा वर्मा',
  sex: 'F' as const,
  institutionId: '0190f5e2-6c4b-7a1e-8f00-000000000001',
  sportId: '0190f5e2-6c4b-7a1e-8f00-000000000002',
  consent: null,
};

describe('athlete schema', () => {
  it('requires a guardian for minors', () => {
    const r = athleteInputSchema.safeParse({ ...base, dateOfBirth: '2011-03-14' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['guardians']);
  });

  it('accepts a minor with a guardian and an adult without', () => {
    expect(
      athleteInputSchema.safeParse({
        ...base,
        dateOfBirth: '2011-03-14',
        guardians: [{ name: 'Ramesh Verma', relationship: 'father', phone: '9876543210' }],
      }).success,
    ).toBe(true);
    expect(athleteInputSchema.safeParse({ ...base, dateOfBirth: '2000-03-14' }).success).toBe(true);
  });

  it('rejects malformed phone numbers and dates', () => {
    const r = athleteInputSchema.safeParse({
      ...base,
      dateOfBirth: '14-03-2011',
      guardians: [{ name: 'X', relationship: 'mother', phone: '12345' }],
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues.length).toBeGreaterThanOrEqual(2);
  });
});

describe('athlete consent status', () => {
  it('must be stated: a consent, or null for none recorded yet', () => {
    const { consent: _omit, ...withoutConsent } = base;
    const r = athleteInputSchema.safeParse({ ...withoutConsent, dateOfBirth: '2000-03-14' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['consent']);
  });
});

describe('coach schema', () => {
  it('requires at least one sport', () => {
    const r = coachInputSchema.safeParse({
      nameEn: 'Sunita Yadav',
      phone: '9876543210',
      sex: 'F',
      employmentType: 'regular',
      institutionId: base.institutionId,
      sportIds: [],
    });
    expect(r.success).toBe(false);
  });
});
