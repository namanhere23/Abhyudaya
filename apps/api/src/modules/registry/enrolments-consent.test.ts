import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, ne } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { createHarness, type Harness } from '../../test/harness';
import { institutionHead, newAthlete } from './fixtures.test-util';

let h: Harness;
let head: Awaited<ReturnType<typeof institutionHead>>;
let district: { token: string; scopeId: string | null };
beforeAll(async () => {
  h = await createHarness();
  head = await institutionHead(h);
  district = await h.tokenFor('district_officer', eq(s.positions.scopeId, head.districtId));
});
afterAll(async () => h?.close());

async function registered(over: Record<string, unknown> = {}) {
  const body = newAthlete(head, over);
  const res = await h.inject('POST', '/api/v1/athletes', { token: head.token, body });
  expect(res.statusCode).toBe(201);
  return { ...(res.json() as { id: string; humanId: string }), body };
}
const profile = async (id: string, token = head.token) =>
  (await h.inject('GET', `/api/v1/athletes/${id}`, { token })).json();

describe('enrolments (FR-REG-05)', () => {
  it('keeps the history when an athlete transfers to another institution', async () => {
    const a = await registered();
    const enrolmentId = (await profile(a.id)).enrolments[0].id;
    // A second institution in the same district offering the same sport.
    const [target] = await h.handle.db
      .select({ id: s.institutions.id })
      .from(s.institutions)
      .innerJoin(s.institutionSports, eq(s.institutionSports.institutionId, s.institutions.id))
      .where(
        and(
          eq(s.institutions.districtId, head.districtId),
          ne(s.institutions.id, head.institutionId),
          eq(s.institutionSports.sportId, head.sportId),
        ),
      );
    expect(target).toBeDefined();

    const res = await h.inject('POST', `/api/v1/enrolments/${enrolmentId}/change`, {
      token: district.token,
      body: {
        status: 'transferred',
        reasonCode: 'transferred',
        effectiveOn: new Date().toISOString().slice(0, 10),
        toInstitutionId: target!.id,
      },
    });
    expect(res.statusCode).toBe(200);
    const after = await profile(a.id, district.token);
    expect(after.enrolments).toHaveLength(2);
    const old = after.enrolments.find((e: { id: string }) => e.id === enrolmentId);
    const current = after.enrolments.find((e: { id: string }) => e.id !== enrolmentId);
    expect(old).toMatchObject({ status: 'transferred', transferredToId: current.id });
    expect(current).toMatchObject({ status: 'active', institutionId: target!.id, isPrimary: true });
    const [row] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.id, a.id));
    expect(row!.primaryInstitutionId).toBe(target!.id);
  });

  it('rejects a second active primary enrolment in the same sport', async () => {
    const a = await registered();
    const res = await h.inject('POST', `/api/v1/athletes/${a.id}/enrolments`, {
      token: head.token,
      body: {
        institutionId: head.institutionId,
        sportId: head.sportId,
        squadId: head.squadId,
        isPrimary: true,
        startOn: '2026-01-05',
      },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('active_enrolment_exists');
  });

  it('needs a valid exit reason, and a closed enrolment cannot change again', async () => {
    const a = await registered();
    const enrolmentId = (await profile(a.id)).enrolments[0].id;
    const url = `/api/v1/enrolments/${enrolmentId}/change`;
    const today = new Date().toISOString().slice(0, 10);
    expect(
      (await h.inject('POST', url, { token: head.token, body: { status: 'exited', effectiveOn: today } }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await h.inject('POST', url, {
          token: head.token,
          body: { status: 'exited', reasonCode: 'bored', effectiveOn: today },
        })
      ).statusCode,
    ).toBe(400);
    const ok = await h.inject('POST', url, {
      token: head.token,
      body: { status: 'exited', reasonCode: 'dropped_out', effectiveOn: today },
    });
    expect(ok.statusCode).toBe(200);
    const again = await h.inject('POST', url, {
      token: head.token,
      body: { status: 'active', effectiveOn: today },
    });
    expect(again.json().code).toBe('enrolment_closed');
  });

  it('records leave and return', async () => {
    const a = await registered();
    const enrolmentId = (await profile(a.id)).enrolments[0].id;
    const url = `/api/v1/enrolments/${enrolmentId}/change`;
    const today = new Date().toISOString().slice(0, 10);
    expect(
      (await h.inject('POST', url, { token: head.token, body: { status: 'on_leave', effectiveOn: today } }))
        .statusCode,
    ).toBe(200);
    expect((await profile(a.id)).enrolments[0].status).toBe('on_leave');
    expect(
      (await h.inject('POST', url, { token: head.token, body: { status: 'active', effectiveOn: today } }))
        .statusCode,
    ).toBe(200);
  });
});

describe('consent (FR-REG-08)', () => {
  async function otpFor(phone: string) {
    const res = await h.inject('POST', '/api/v1/consents/otp', {
      token: head.token,
      body: { phone, athleteName: 'Test', lang: 'hi' },
    });
    expect(res.statusCode).toBe(200);
    return res.json() as { otpId: string; demoCode: string };
  }

  it('records guardian consent with an OTP sent to the guardian’s phone', async () => {
    const a = await registered();
    const phone = a.body.guardians[0]!.phone;
    const otp = await otpFor(phone);
    expect(h.sms.sent.at(-1)?.to).toContain(phone.slice(-10));
    const res = await h.inject('POST', `/api/v1/athletes/${a.id}/consents`, {
      token: head.token,
      body: {
        noticeVersion: '2026-v1',
        purposes: ['development_monitoring', 'video'],
        method: 'paper_guardian_otp',
        otpId: otp.otpId,
        otpCode: otp.demoCode,
      },
    });
    expect(res.statusCode).toBe(201);
    const p = await profile(a.id);
    expect(p.consentPurposes).toEqual(expect.arrayContaining(['development_monitoring', 'video']));
    expect(p.consents[0]).toMatchObject({
      guardianName: a.body.guardians[0]!.name,
      method: 'paper_guardian_otp',
    });
    expect(p.consents[0].otpVerifiedAt).not.toBeNull();

    // A code is single-use.
    const replay = await h.inject('POST', `/api/v1/athletes/${a.id}/consents`, {
      token: head.token,
      body: {
        noticeVersion: '2026-v1',
        purposes: ['development_monitoring'],
        method: 'paper_guardian_otp',
        otpId: otp.otpId,
        otpCode: otp.demoCode,
      },
    });
    expect(replay.json().code).toBe('consent_otp_invalid');
  });

  it('counts a wrong code and refuses it', async () => {
    const a = await registered();
    const otp = await otpFor(a.body.guardians[0]!.phone);
    const wrong = otp.demoCode === '000000' ? '111111' : '000000';
    const res = await h.inject('POST', `/api/v1/athletes/${a.id}/consents`, {
      token: head.token,
      body: {
        noticeVersion: '2026-v1',
        purposes: ['development_monitoring'],
        method: 'digital_otp',
        otpId: otp.otpId,
        otpCode: wrong,
      },
    });
    expect(res.json().code).toBe('consent_otp_invalid');
    const [row] = await h.handle.db.select().from(s.otpCodes).where(eq(s.otpCodes.id, otp.otpId));
    expect(row!.attempts).toBe(1);
  });

  it('refuses a code sent to a phone that is not the athlete’s guardian', async () => {
    const a = await registered();
    const otp = await otpFor('9123400001');
    const res = await h.inject('POST', `/api/v1/athletes/${a.id}/consents`, {
      token: head.token,
      body: {
        noticeVersion: '2026-v1',
        purposes: ['development_monitoring'],
        method: 'digital_otp',
        otpId: otp.otpId,
        otpCode: otp.demoCode,
      },
    });
    expect(res.json().code).toBe('consent_phone_mismatch');
  });

  it('allows "other legal basis" only at state level', async () => {
    const a = await registered();
    const body = {
      noticeVersion: '2026-v1',
      purposes: ['development_monitoring'],
      method: 'other_legal_basis',
    };
    const local = await h.inject('POST', `/api/v1/athletes/${a.id}/consents`, { token: head.token, body });
    expect(local.statusCode).toBe(403);
    const admin = await h.tokenFor('mis_admin');
    expect(
      (await h.inject('POST', `/api/v1/athletes/${a.id}/consents`, { token: admin.token, body })).statusCode,
    ).toBe(201);
  });

  it('blocks result and attendance capture without consent, and again after withdrawal', async () => {
    const a = await registered();
    const gate = h.app.services.consent;
    await expect(gate.gate(a.id, 'result')).rejects.toMatchObject({ code: 'consent_required' });
    await expect(gate.gate(a.id, 'attendance')).rejects.toMatchObject({ code: 'consent_required' });

    const otp = await otpFor(a.body.guardians[0]!.phone);
    await h.inject('POST', `/api/v1/athletes/${a.id}/consents`, {
      token: head.token,
      body: {
        noticeVersion: '2026-v1',
        purposes: ['development_monitoring', 'video'],
        method: 'paper_guardian_otp',
        otpId: otp.otpId,
        otpCode: otp.demoCode,
      },
    });
    await expect(gate.gate(a.id, 'result')).resolves.toBeUndefined();
    await expect(gate.gate(a.id, 'video')).resolves.toBeUndefined();

    const w = await h.inject('POST', `/api/v1/athletes/${a.id}/consents/withdraw`, {
      token: head.token,
      body: { purposes: ['video'] },
    });
    expect(w.statusCode).toBe(200);
    await expect(gate.gate(a.id, 'video')).rejects.toMatchObject({ code: 'consent_required' });
    await expect(gate.gate(a.id, 'result')).resolves.toBeUndefined();
    expect((await profile(a.id)).consentStatus).toBe('core');

    await h.inject('POST', `/api/v1/athletes/${a.id}/consents/withdraw`, {
      token: head.token,
      body: { purposes: ['development_monitoring'] },
    });
    await expect(gate.gate(a.id, 'result')).rejects.toMatchObject({ code: 'consent_required' });
    expect((await profile(a.id)).consentStatus).toBe('withdrawn');
  });
});
