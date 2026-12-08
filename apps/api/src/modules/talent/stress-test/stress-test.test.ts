import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { schema as s } from '@khel/db';
import { istToday, uuidv7, type ReviewSetup, type ReviewRun } from '@khel/core';
import { createHarness, type Harness } from '../../../test/harness';
import { composeSelectionReview, type SelectionReviewWriter } from '../../../adapters/llm/selection-review';

let h: Harness, token: string, eventId: string, runId: string;
let setup: ReviewSetup;
const call = (method: string, path: string, body?: unknown) =>
  h.inject(method, `/api/v1/selections/${eventId}${path}`, { token, body });
beforeAll(async () => {
  h = await createHarness();
  token = (await h.tokenFor('directorate')).token;
  await h.app.services.analyticsRunner.runAll({ asOf: istToday() });
  const [a] = await h.handle.db.select().from(s.athletes).where(eq(s.athletes.nameEn, 'Asha Verma'));
  const event = await h.inject('POST', '/api/v1/selections', {
    token,
    body: { name: 'Evidence review', sportId: a!.primarySportId, ageMin: 8, ageMax: 20, intake: 3 },
  });
  expect(event.statusCode, event.body).toBe(201);
  eventId = event.json().id;
  expect((await call('POST', '/pool')).statusCode).toBe(200);
}, 180000);
afterAll(() => h?.close());

describe('selection stress test workflow', () => {
  it('is discoverable for a scoped event and refuses running without approved criteria', async () => {
    const response = await call('GET', '/stress-test');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    setup = response.json();
    expect(setup.enabled).toBe(true);
    expect(setup.catalog.length).toBeGreaterThan(0);
    expect((await call('POST', '/stress-tests', { lang: 'en', requestId: uuidv7() })).statusCode).toBe(422);
  });
  it('approves only real criteria and prevents outdated approval', async () => {
    const c = setup.catalog[0]!;
    const rubric = {
      version: 1,
      formula: 'weighted_percentile_v1',
      validFrom: setup.suggestedFrom,
      asOf: setup.asOf,
      criteria: [
        { key: c.key, basis: c.basis, label: c.label, weight: 1, minWeight: 1, maxWeight: 1, minimum: null },
      ],
    };
    const body = { rubric, reason: 'Published assessment criterion', expectedRevision: setup.revision };
    const response = await call('POST', '/rubrics', body);
    expect(response.statusCode, response.body).toBe(200);
    expect((await call('POST', '/rubrics', body)).statusCode).toBe(409);
  });
  it('saves an auditable fallback review and deduplicates concurrent requests', async () => {
    const requestId = uuidv7();
    const responses = await Promise.all([
      call('POST', '/stress-tests', { lang: 'en', requestId }),
      call('POST', '/stress-tests', { lang: 'en', requestId }),
    ]);
    expect(responses.map((r) => r.statusCode)).toEqual([200, 200]);
    runId = responses[0]!.json().id;
    expect(responses[1]!.json().id).toBe(runId);
    const detail = await call('GET', `/stress-tests/${runId}`);
    expect(detail.statusCode, detail.body).toBe(200);
    const run = detail.json() as ReviewRun;
    expect(run.status).toBe('completed');
    expect(run.stale).toBe(false);
    expect(run.mode).toBe('deterministic_only');
    expect(run.candidates.length).toBeGreaterThan(0);
    expect(detail.body).not.toContain('Asha Verma');
    expect(run.candidates.flatMap((c) => c.evidence).some((e) => e.sourceId && e.sourceVersion)).toBe(true);
    expect((await call('POST', '/stress-tests', { lang: 'hi', requestId })).statusCode).toBe(409);
  });
  it('supports exploratory scenarios and panel responses without changing decisions', async () => {
    const before = await h.handle.db
      .select()
      .from(s.selectionCandidates)
      .where(eq(s.selectionCandidates.selectionId, eventId));
    const run = (await call('GET', `/stress-tests/${runId}`)).json() as ReviewRun;
    const weights = Object.fromEntries(run.rubric.criteria.map((c) => [c.key, c.weight]));
    const scenario = await call('POST', `/stress-tests/${runId}/scenarios`, { weights });
    expect(scenario.statusCode, scenario.body).toBe(200);
    expect(scenario.json().scores).toEqual(run.analysis.scores);
    const after = await h.handle.db
      .select()
      .from(s.selectionCandidates)
      .where(eq(s.selectionCandidates.selectionId, eventId));
    expect(after.map((c) => c.decision)).toEqual(before.map((c) => c.decision));
    expect(
      (
        await call('POST', `/stress-tests/${runId}/responses`, {
          findingId: 'bogus',
          action: 'acknowledged',
          reason: 'Reviewed all evidence',
        })
      ).statusCode,
    ).toBe(404);
    for (const finding of run.analysis.findings)
      expect(
        (
          await call('POST', `/stress-tests/${runId}/responses`, {
            findingId: finding.id,
            action: 'acknowledged',
            reason: 'Reviewed source and noted the limitation',
          })
        ).statusCode,
      ).toBe(200);
    expect(
      (
        await call('POST', `/stress-tests/${runId}/review`, {
          reason: 'Panel reviewed all available evidence',
        })
      ).statusCode,
    ).toBe(200);
    const exported = await call('GET', `/stress-tests/${runId}/export.json`);
    expect(exported.statusCode).toBe(200);
    expect(exported.json().advisory).toBe(true);
  });
  it('rejects another event ID, expired panel access and stale analysis', async () => {
    const wrong = await h.inject('GET', `/api/v1/selections/${uuidv7()}/stress-tests/${runId}`, { token });
    expect(wrong.statusCode).toBe(404);
    const member = await h.tokenFor('panel_member');
    const [panel] = await h.handle.db
      .insert(s.panelMembers)
      .values({ selectionId: eventId, userId: member.userId, expiresAt: new Date(Date.now() + 60000) })
      .returning();
    const run = (await call('GET', `/stress-tests/${runId}`)).json() as ReviewRun;
    const replay = {
      token: member.token,
      headers: { 'idempotency-key': 'review-scenario-replay' },
      body: { weights: Object.fromEntries(run.rubric.criteria.map((c) => [c.key, c.weight])) },
    };
    const scenarioPath = `/api/v1/selections/${eventId}/stress-tests/${runId}/scenarios`;
    expect((await h.inject('POST', scenarioPath, replay)).statusCode).toBe(200);
    await h.handle.db
      .update(s.panelMembers)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(s.panelMembers.id, panel!.id));
    expect((await h.inject('POST', scenarioPath, replay)).statusCode).toBe(404);
    expect(
      (await h.inject('GET', `/api/v1/selections/${eventId}/stress-tests/${runId}`, { token: member.token }))
        .statusCode,
    ).toBe(404);
    await h.handle.db
      .update(s.selectionEvents)
      .set({ reviewRevision: sql`${s.selectionEvents.reviewRevision}+1` })
      .where(eq(s.selectionEvents.id, eventId));
    expect((await call('GET', `/stress-tests/${runId}`)).json().stale).toBe(true);
    expect((await call('POST', `/stress-tests/${runId}/scenarios`, { weights: {} })).statusCode).toBe(409);
  });
  it('withdraws access to stored evidence when consent is withdrawn', async () => {
    const [stored] = await h.handle.db
      .select()
      .from(s.selectionReviewRuns)
      .where(eq(s.selectionReviewRuns.id, runId));
    const id = (stored!.principal.subjectIds as string[])[0]!;
    await h.handle.db.update(s.athletes).set({ consentPurposes: [] }).where(eq(s.athletes.id, id));
    expect((await call('GET', `/stress-tests/${runId}`)).statusCode).toBe(404);
  });
});

describe('bounded AI review grounding', () => {
  const findings = [
    {
      id: 'F-1',
      kind: 'missing_evidence' as const,
      candidates: ['C-01'],
      criterionKey: 'speed',
      evidenceIds: ['secret-source'],
      values: [],
    },
  ];
  it('uses AI priority/questions only when they refer to supported findings', async () => {
    const cfg = {
      ...(await h.app.services.config.get<Record<string, unknown>>('selection.stress_test')),
      aiEnabled: true,
    };
    const settings = (await import('@khel/core')).selectionReviewSettings.parse(cfg);
    let sent = '';
    const writer: SelectionReviewWriter = {
      model: 'fake',
      async write(f) {
        sent = JSON.stringify(f);
        return { challenges: [{ findingId: 'F-1', question: 'check_evidence' }] };
      },
    };
    expect((await composeSelectionReview(findings, 'en', settings, writer)).mode).toBe('ai_assisted');
    expect(sent).not.toContain('secret-source');
    expect(sent).not.toContain('speed');
    for (const reply of [
      { challenges: [{ findingId: 'F-999', question: 'check_evidence' }] },
      { challenges: [{ findingId: 'F-1', question: 'compare_records' }] },
      { challenges: [{ findingId: 'F-1', question: 'check_evidence', explanation: 'Selected 99 athletes' }] },
    ]) {
      const result = await composeSelectionReview(findings, 'hi', settings, {
        model: 'fake',
        async write() {
          return reply;
        },
      });
      expect(result.mode).toBe('deterministic_only');
    }
    const outage = await composeSelectionReview(findings, 'hi', settings, {
      model: 'fake',
      async write() {
        throw new Error('Provider unavailable');
      },
    });
    expect(outage.mode).toBe('deterministic_only');
    expect(outage.fallback).toBe('ai_unavailable');
    expect(outage.advice[0]!.explanation).not.toContain('selectionReview.');
  });
});
