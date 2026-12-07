import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { countWords, istToday, lastCompletePeriod } from '@khel/core';
import { NarrativeError, RecordingNarrativeWriter, type NarrativeRequest } from '../../adapters';
import { createHarness, type Harness } from '../../test/harness';
import type { AuthUser } from '../../policy/types';

let h: Harness;
let reply: (req: NarrativeRequest) => string = () => '';
const writer = new RecordingNarrativeWriter((req) => reply(req));
let athleteId: string;
let profile: {
  name: string;
  nameHi: string | null;
  humanId: string;
  institution: string;
  institutionId: string;
};
let head: { token: string; userId: string; positionId: string; scopeId: string | null };
let self: string;
let guardian: string;

const rows = async <T>(q: ReturnType<typeof sql>) =>
  ((await h.handle.db.execute(q)) as unknown as { rows: T[] }).rows;
const call = (method: string, url: string, token: string, body?: unknown) =>
  h.inject(method as 'GET', `/api/v1${url}`, { token, body });
type View = {
  id: string;
  text: string;
  draftText: string | null;
  generator: string;
  model: string | null;
  fallback: string | null;
  unsupported: string[];
  status: string;
  edited: boolean;
};

beforeAll(async () => {
  h = await createHarness({ adapters: { narrativeWriter: writer } });
  const athleteUser = await h.tokenFor('athlete');
  self = athleteUser.token;
  const [a] = await rows<typeof profile & { id: string }>(sql`
    select a.id, a.name_en name, a.name_hi "nameHi", a.human_id "humanId", i.name institution, i.id "institutionId"
    from athletes a join institutions i on i.id = a.primary_institution_id where a.user_id = ${athleteUser.userId}`);
  athleteId = a!.id;
  guardian = (
    await h.tokenFor(
      'guardian',
      sql`holder_user_id in (select g.user_id from guardians g where g.athlete_id = ${athleteId})`,
    )
  ).token;
  profile = a!;
  head = await h.tokenFor('institution_head', sql`scope_id = ${a!.institutionId}`).then((t) => ({
    token: t.token,
    userId: t.userId,
    positionId: t.positionId,
    scopeId: t.scopeId,
  }));
}, 240_000);
afterAll(() => h?.close());

const draft = async (body: Record<string, unknown> = {}) => {
  const res = await call('POST', `/athletes/${athleteId}/narratives`, head.token, body);
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as View;
};

describe('athlete summaries (P18-T02)', () => {
  it('sends the writer pseudonymised facts only and puts the names back in its reply', async () => {
    writer.requests.length = 0;
    reply = (req) => {
      const f = req.facts as { athlete: string; period: string; attendance: { sessions: number } };
      return `${f.athlete} had ${f.attendance.sessions} training sessions in ${f.period}.`;
    };
    const v = await draft();
    expect(v).toMatchObject({ generator: 'llm', model: 'recording', status: 'draft', fallback: null });
    expect(v.text.startsWith(`${profile.name} had `)).toBe(true);
    const sent = JSON.stringify(writer.requests);
    expect(writer.requests).toHaveLength(1);
    for (const leak of [profile.name, profile.nameHi, profile.humanId, profile.institution].filter(Boolean))
      expect(sent).not.toContain(leak);
    expect(writer.requests[0]!.facts.athlete).toBe('[ATHLETE]');
    expect(writer.requests[0]!.maxWords).toBe(120);
  });

  it('discards a draft with an invented number for the template, keeping the reason for review', async () => {
    reply = () => '[ATHLETE] attended 97% of 431 sessions.';
    const v = await draft();
    expect(v).toMatchObject({ generator: 'template', model: null, fallback: 'ungrounded' });
    expect(v.unsupported).toEqual(expect.arrayContaining(['431']));
    expect(v.text).toContain(profile.name);
    expect(countWords(v.text)).toBeLessThanOrEqual(120);
  });

  it('falls back to the template when the writer fails, in Hindi too, within the word limit', async () => {
    reply = () => {
      throw new NarrativeError('ai_unavailable', 'down');
    };
    const v = await draft({ lang: 'hi' });
    expect(v).toMatchObject({ generator: 'template', fallback: 'ai_unavailable' });
    expect(v.text).toMatch(/[ऀ-ॿ]/);
    expect(countWords(v.text)).toBeLessThanOrEqual(120);
    reply = () => Array.from({ length: 130 }, () => 'word').join(' ');
    expect((await draft()).fallback).toBe('too_long');
  });

  it('shows the athlete and guardian nothing until a reviewer approves, then only the approved text', async () => {
    const before = await call('GET', `/athletes/${athleteId}/narratives`, self);
    expect(before.statusCode).toBe(200);
    expect(before.json()).toEqual([]);
    reply = () => '[ATHLETE] keeps training.';
    const v = await draft();
    const edited = await call('PATCH', `/narratives/${v.id}`, head.token, { text: 'Keep it up this month.' });
    expect(edited.statusCode, edited.body).toBe(200);
    expect(edited.json()).toMatchObject({ text: 'Keep it up this month.', draftText: v.text, edited: true });
    const ok = await call('POST', `/narratives/${v.id}/decision`, head.token, { decision: 'approve' });
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ status: 'approved' });
    for (const token of [self, guardian]) {
      const list = (await call('GET', `/athletes/${athleteId}/narratives`, token)).json() as View[];
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({
        id: v.id,
        text: 'Keep it up this month.',
        draftText: null,
        model: null,
      });
    }
    // Decided versions are frozen; reviewers keep seeing every version.
    expect((await call('PATCH', `/narratives/${v.id}`, head.token, { text: 'Changed' })).statusCode).toBe(
      422,
    );
    const all = (await call('GET', `/athletes/${athleteId}/narratives`, head.token)).json() as View[];
    expect(all.length).toBeGreaterThanOrEqual(5);
  });

  it('lets only reviewers in scope draft and decide', async () => {
    expect((await call('POST', `/athletes/${athleteId}/narratives`, self, {})).statusCode).toBe(403);
    const other = await h.tokenFor('institution_head', sql`scope_id <> ${profile.institutionId}`);
    expect((await call('POST', `/athletes/${athleteId}/narratives`, other.token, {})).statusCode).toBe(404);
    const v = await draft();
    expect(
      (await call('POST', `/narratives/${v.id}/decision`, guardian, { decision: 'approve' })).statusCode,
    ).toBe(403);
    const rej = await call('POST', `/narratives/${v.id}/decision`, head.token, { decision: 'reject' });
    expect(rej.json()).toMatchObject({ status: 'rejected' });
    const long = Array.from({ length: 121 }, () => 'w').join(' ');
    const v2 = await draft();
    expect((await call('PATCH', `/narratives/${v2.id}`, head.token, { text: long })).statusCode).toBe(422);
  });
});

describe('report narratives (P18-T03)', () => {
  it('drafts the institution narrative from dashboard figures and puts the approved text in the monthly report', async () => {
    writer.requests.length = 0;
    reply = (req) => {
      const f = req.facts as { place: string; period: string };
      return `Monthly summary for ${f.place}, ${f.period}.`;
    };
    const res = await call('POST', '/narratives', head.token, {
      kind: 'institution_report',
      subjectId: profile.institutionId,
    });
    expect(res.statusCode, res.body).toBe(201);
    const v = res.json() as View;
    expect(v).toMatchObject({ generator: 'llm', text: expect.stringContaining(profile.institution) });
    expect(JSON.stringify(writer.requests)).not.toContain(profile.institution);
    expect(
      (await call('POST', `/narratives/${v.id}/decision`, head.token, { decision: 'approve' })).statusCode,
    ).toBe(200);
    const list = (
      await call('GET', `/narratives?kind=institution_report&subjectId=${profile.institutionId}`, head.token)
    ).json() as View[];
    expect(list[0]).toMatchObject({ id: v.id, status: 'approved' });

    const user: AuthUser = {
      userId: head.userId,
      positionId: head.positionId,
      role: 'institution_head',
      scopeLevel: 'institution',
      scopeId: head.scopeId,
      deviceId: null,
      demo: false,
    };
    // The report body is private to the service; reading it avoids parsing compressed PDF text.
    const reports = h.app.services.reports as unknown as {
      content: (
        ...a: unknown[]
      ) => Promise<{ sections: { heading: string; paragraph?: string; note?: string }[] }>;
    };
    const doc = await reports.content(
      user,
      'institution_monthly',
      profile.institutionId,
      lastCompletePeriod('month', istToday()),
      'en',
      new Date(),
    );
    expect(doc.sections[0]).toMatchObject({ paragraph: v.text, note: expect.stringContaining('AI-drafted') });
    const pdf = await call('POST', '/reports', head.token, {
      kind: 'institution_monthly',
      subjectId: profile.institutionId,
    });
    expect(pdf.statusCode, pdf.body).toBe(201);
  }, 90_000);
});
