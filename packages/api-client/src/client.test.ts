import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError, MemoryTokenStore, NetworkError } from './index';

const json = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

function setup(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const store = new MemoryTokenStore();
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) =>
    handler(String(url), init ?? {}),
  );
  const onSessionExpired = vi.fn();
  const client = new ApiClient({
    baseUrl: 'http://api.test/',
    store,
    fetch: fetch as unknown as typeof globalThis.fetch,
    onSessionExpired,
    language: () => 'hi',
  });
  return { client, store, fetch, onSessionExpired };
}

const tokens = (n: number) => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}-${'x'.repeat(20)}`,
});

describe('ApiClient', () => {
  it('sends the bearer token, language and JSON body to /api/v1', async () => {
    const { client, store, fetch } = setup(() => json(200, { ok: true }));
    store.set(tokens(1));
    await client.post('/things', { a: 1 }, { idempotencyKey: 'key-123456' });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('http://api.test/api/v1/things');
    const headers = init!.headers as Record<string, string>;
    expect(headers.authorization).toBe('Bearer access-1');
    expect(headers['accept-language']).toBe('hi');
    expect(headers['idempotency-key']).toBe('key-123456');
    expect(init!.body).toBe('{"a":1}');
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    const { client, store, fetch } = setup((url, init) => {
      if (url.endsWith('/auth/refresh')) return json(200, { ...tokens(2), expiresIn: 900 });
      const auth = (init.headers as Record<string, string>).authorization;
      return auth === 'Bearer access-2'
        ? json(200, { id: 'me' })
        : json(401, { type: '/problems/unauthorized', title: 'Not signed in', status: 401, errorId: 'e' });
    });
    store.set(tokens(1));
    await expect(client.get('/me')).resolves.toEqual({ id: 'me' });
    expect(store.get()).toEqual(tokens(2));
    expect(fetch.mock.calls.map(([u]) => String(u).replace('http://api.test/api/v1', ''))).toEqual([
      '/me',
      '/auth/refresh',
      '/me',
    ]);
  });

  it('shares a single refresh between concurrent requests', async () => {
    let refreshes = 0;
    const { client, store } = setup(async (url, init) => {
      if (url.endsWith('/auth/refresh')) {
        refreshes++;
        await new Promise((r) => setTimeout(r, 10));
        return json(200, { ...tokens(2), expiresIn: 900 });
      }
      const auth = (init.headers as Record<string, string>).authorization;
      return auth === 'Bearer access-2' ? json(200, { url }) : json(401, null);
    });
    store.set(tokens(1));
    await Promise.all([client.get('/a'), client.get('/b'), client.get('/c')]);
    expect(refreshes).toBe(1);
  });

  it('clears the session and notifies when refresh is refused', async () => {
    const { client, store, onSessionExpired } = setup((url) =>
      url.endsWith('/auth/refresh')
        ? json(401, { type: '/problems/unauthorized', title: 'Not signed in', status: 401, errorId: 'e' })
        : json(401, { type: '/problems/unauthorized', title: 'Not signed in', status: 401, errorId: 'e' }),
    );
    store.set(tokens(1));
    const err = await client.get('/me').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
    expect(store.get()).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledOnce();
  });

  it('keeps the session when offline and raises a NetworkError', async () => {
    const { client, store } = setup(() => {
      throw new TypeError('fetch failed');
    });
    store.set(tokens(1));
    await expect(client.get('/me')).rejects.toBeInstanceOf(NetworkError);
    expect(store.get()).toEqual(tokens(1));
  });

  it('exposes problem details and field errors for forms', async () => {
    const { client } = setup(() =>
      json(400, {
        type: '/problems/validation',
        title: 'Invalid request',
        status: 400,
        errorId: 'e1',
        errors: [{ path: 'body.phone', message: 'Enter a valid 10-digit mobile number' }],
      }),
    );
    const err = (await client.auth.requestOtp('12').catch((e: unknown) => e)) as ApiError;
    expect(err.problem?.errorId).toBe('e1');
    expect(err.fieldErrors).toEqual({ 'body.phone': 'Enter a valid 10-digit mobile number' });
  });

  it('stores tokens after sign-in and forgets them on logout', async () => {
    const { client, store } = setup((url) =>
      url.endsWith('/auth/logout')
        ? new Response(null, { status: 204 })
        : json(200, { ...tokens(5), expiresIn: 900 }),
    );
    await client.auth.verifyOtp({ phone: '9000000001', code: '123456' });
    expect(store.get()).toEqual(tokens(5));
    await client.auth.logout();
    expect(store.get()).toBeNull();
  });

  it('signs sync pushes when given a signer and reports an unchanged reference pack', async () => {
    const { client, store, fetch } = setup((url, init) => {
      if (url.endsWith('/sync/push')) return json(200, { results: [{ clientId: 'c1', status: 'accepted' }] });
      const inm = (init.headers as Record<string, string>)['if-none-match'];
      if (inm === 'W/"v1"') return new Response(null, { status: 304 });
      return new Response(JSON.stringify({ tests: [], settings: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json', etag: 'W/"v1"' },
      });
    });
    store.set(tokens(1));
    const sign = vi.fn(() => 't=1,v1=abc');
    const results = await client.sync.push(
      [{ clientId: 'c1', entity: 'attendance', op: 'upsert', payload: {} }],
      sign,
    );
    expect(results[0]!.status).toBe('accepted');
    expect(sign).toHaveBeenCalledWith({ batch: [expect.objectContaining({ clientId: 'c1' })] });
    expect((fetch.mock.calls[0]![1]!.headers as Record<string, string>)['x-khel-signature']).toBe(
      't=1,v1=abc',
    );

    const first = await client.sync.reference();
    expect(first).toEqual({ notModified: false, data: { tests: [], settings: {} }, etag: 'W/"v1"' });
    expect(await client.sync.reference('W/"v1"')).toEqual({ notModified: true });
  });
});

describe('registry calls', () => {
  it('builds list queries, dropping empty filters', async () => {
    const { client, store, fetch } = setup(() => json(200, { items: [], total: 0, nextCursor: null }));
    store.set(tokens(1));
    await client.registry.athletes.list({ q: 'Priya', sex: 'F', squadId: undefined, ageMin: 12, limit: 25 });
    expect(fetch.mock.calls[0]![0]).toBe('http://api.test/api/v1/athletes?q=Priya&sex=F&ageMin=12&limit=25');
    await client.registry.coaches.list({ active: false, qualification: 'NIS Diploma' });
    expect(fetch.mock.calls[1]![0]).toBe(
      'http://api.test/api/v1/coaches?active=false&qualification=NIS%20Diploma',
    );
  });

  it('downloads an ID card as text and surfaces a problem as ApiError', async () => {
    const { client, store } = setup((url) =>
      url.endsWith('/ok/card.svg')
        ? new Response('<svg>UPA-26-000001-5</svg>', {
            status: 200,
            headers: { 'content-type': 'image/svg+xml' },
          })
        : new Response(JSON.stringify({ type: 'x', title: 'Not found', status: 404, errorId: 'e' }), {
            status: 404,
          }),
    );
    store.set(tokens(1));
    await expect(client.registry.athletes.cardSvg('ok')).resolves.toContain('UPA-26-000001-5');
    await expect(client.registry.athletes.cardSvg('missing')).rejects.toBeInstanceOf(ApiError);
  });

  it('records a result, lists held results for verification and fetches score sheets as text', async () => {
    const { client, store, fetch } = setup((url, init) => {
      if (url.endsWith('/sheet.html'))
        return new Response('<html>लंबाई</html>', { status: 200, headers: { 'content-type': 'text/html' } });
      if (init.method === 'POST') return json(200, { id: 'r1', created: true, feedback: null });
      return json(200, []);
    });
    store.set(tokens(1));
    await client.assessment.results.record({ id: 'r1' } as never);
    expect(fetch.mock.calls[0]![0]).toBe('http://api.test/api/v1/results');
    await client.assessment.results.held(true);
    expect(fetch.mock.calls[1]![0]).toBe('http://api.test/api/v1/results/held?toVerify=true');
    await client.assessment.results.held();
    expect(fetch.mock.calls[2]![0]).toBe('http://api.test/api/v1/results/held');
    await expect(client.assessment.events.sheetHtml('e1')).resolves.toContain('लंबाई');
  });

  it('reads an athlete’s analytics, a metric and an explanation, and starts a run', async () => {
    const { client, store, fetch } = setup(() => json(200, {}));
    store.set(tokens(1));
    await client.analytics.forAthlete('a1');
    await client.analytics.metric('a1', 'speed');
    await client.analytics.explain('m1');
    await client.analytics.run({ wait: true });
    expect(fetch.mock.calls.map((c) => [c[0], c[1]?.method ?? 'GET'])).toEqual([
      ['http://api.test/api/v1/athletes/a1/analytics', 'GET'],
      ['http://api.test/api/v1/athletes/a1/metrics/speed', 'GET'],
      ['http://api.test/api/v1/explain/m1', 'GET'],
      ['http://api.test/api/v1/admin/analytics/run', 'POST'],
    ]);
  });

  it('reads the athlete dashboard and history, and manages goals', async () => {
    const { client, store, fetch } = setup(() => json(200, {}));
    store.set(tokens(1));
    await client.insights.dashboard('a1');
    await client.insights.assessmentHistory('a1', { testCode: 'SPRINT_50M' });
    await client.insights.goals.create('a1', { kind: 'custom', titleEn: 'x', targetDate: '2027-01-01' });
    await client.insights.goals.update('g1', { version: 1, status: 'achieved' });
    expect(fetch.mock.calls.map((c) => [c[0], c[1]?.method ?? 'GET'])).toEqual([
      ['http://api.test/api/v1/athletes/a1/dashboard', 'GET'],
      ['http://api.test/api/v1/athletes/a1/history/assessments?testCode=SPRINT_50M', 'GET'],
      ['http://api.test/api/v1/athletes/a1/goals', 'POST'],
      ['http://api.test/api/v1/goals/g1', 'PATCH'],
    ]);
  });

  it('reads the calendar, enters and verifies results, and reviews extracted rows', async () => {
    const { client, fetch } = setup(() => json(200, {}));
    await client.competitions.list({ status: 'approved' });
    await client.competitions.results.batch('c1', []);
    await client.competitions.results.verifyMany(['r1'], 'verified');
    await client.competitions.extractions.review('x1', 3, { status: 'rejected' });
    await client.competitions.extractions.complete('x1');
    expect(fetch.mock.calls.map((c) => [c[0], c[1]?.method ?? 'GET'])).toEqual([
      ['http://api.test/api/v1/competitions?status=approved', 'GET'],
      ['http://api.test/api/v1/competitions/c1/results/batch', 'POST'],
      ['http://api.test/api/v1/competition-results/verification', 'POST'],
      ['http://api.test/api/v1/extractions/x1/rows/3', 'PATCH'],
      ['http://api.test/api/v1/extractions/x1/complete', 'POST'],
    ]);
  });

  it('works the case inbox, rules and notification preferences', async () => {
    const { client, fetch } = setup(() => json(200, {}));
    await client.alerts.cases.list({ mine: true, state: 'open' });
    await client.alerts.cases.transition('k1', { to: 'acknowledged', version: 1 });
    await client.alerts.cases.snooze('k1', { until: '2026-12-20', reasonCode: 'exams', version: 2 });
    await client.alerts.rules.simulate('absence', { streak: 4 });
    await client.notifications.setPreferences({ push: true, sms: false, whatsapp: false, digest: true });
    await client.notifications.readAll();
    expect(fetch.mock.calls.map((c) => [c[0], c[1]?.method ?? 'GET'])).toEqual([
      ['http://api.test/api/v1/cases?mine=true&state=open', 'GET'],
      ['http://api.test/api/v1/cases/k1/transition', 'POST'],
      ['http://api.test/api/v1/cases/k1/snooze', 'POST'],
      ['http://api.test/api/v1/alert-rules/absence/simulate', 'POST'],
      ['http://api.test/api/v1/notifications/preferences', 'PUT'],
      ['http://api.test/api/v1/notifications/read-all', 'POST'],
    ]);
  });

  it('reads the watchlist, nominates, runs selections with masked comparison and records trials', async () => {
    const { client, fetch } = setup(() => json(200, {}));
    await client.talent.watchlist({ minSignal: 70, flag: 'high_signal' });
    await client.talent.nominations.create({ athleteId: 'a1', reason: 'Quick learner' });
    await client.talent.review('a1', { action: 'invite', reason: 'Strong sprint results' });
    await client.selections.get('s1', true);
    await client.selections.compare('s1', ['c1', 'c2']);
    await client.selections.decide('s1', 'c1', { decision: 'selected', reason: 'Best evidence' });
    await client.selections.removePanelMember('s1', 'p1');
    await client.trials.recordResults('t1', 'p1', { SPRINT_50M: 8.1 });
    expect(fetch.mock.calls.map((c) => [c[0], c[1]?.method ?? 'GET'])).toEqual([
      ['http://api.test/api/v1/talent/watchlist?minSignal=70&flag=high_signal', 'GET'],
      ['http://api.test/api/v1/talent/nominations', 'POST'],
      ['http://api.test/api/v1/talent/athletes/a1/actions', 'POST'],
      ['http://api.test/api/v1/selections/s1?unmask=true', 'GET'],
      ['http://api.test/api/v1/selections/s1/compare?ids=c1%2Cc2', 'GET'],
      ['http://api.test/api/v1/selections/s1/candidates/c1/decision', 'POST'],
      ['http://api.test/api/v1/selections/s1/panel/p1', 'DELETE'],
      ['http://api.test/api/v1/trials/t1/prospects/p1/results', 'PUT'],
    ]);
  });

  it('reads coach reviews and funnels, records plans and requests, and answers the survey', async () => {
    const { client, fetch } = setup(() => json(200, {}));
    await client.coaching.run('2026-09-30');
    await client.coaching.review('k1');
    await client.coaching.share('k1', '2026-09-30');
    await client.coaching.funnel({ sportId: 'sp1' });
    await client.coaching.plans.updateAction('pa1', 'done');
    await client.coaching.requests.decide('r1', { decision: 'approved', reason: 'Budget available' });
    await client.coaching.surveys.respond('f1', { scores: { explains: 4 } });
    await client.registry.coaches.list({ category: 'below' });
    expect(fetch.mock.calls.map((c) => [c[0], c[1]?.method ?? 'GET'])).toEqual([
      ['http://api.test/api/v1/coaching/run?periodEnd=2026-09-30', 'POST'],
      ['http://api.test/api/v1/coaching/coaches/k1/review', 'GET'],
      ['http://api.test/api/v1/coaching/coaches/k1/reviews/2026-09-30/share', 'POST'],
      ['http://api.test/api/v1/coaching/funnel?sportId=sp1', 'GET'],
      ['http://api.test/api/v1/coaching/plan-actions/pa1', 'PATCH'],
      ['http://api.test/api/v1/coaching/requests/r1/decision', 'POST'],
      ['http://api.test/api/v1/coaching/surveys/f1/responses', 'POST'],
      ['http://api.test/api/v1/coaches?category=below', 'GET'],
    ]);
  });

  it('reads achievements, insights and leaderboards', async () => {
    const { client, fetch } = setup(() => json(200, {}));
    await client.gamification.me();
    await client.gamification.profile('athlete', 'a1');
    await client.gamification.markSeen('coach', 'k1');
    await client.gamification.insights('a1');
    await client.gamification.boards();
    await client.gamification.board('ATH_XP', { scopeLevel: 'district', sex: 'F' });
    expect(fetch.mock.calls.map((c) => [c[0], c[1]?.method ?? 'GET'])).toEqual([
      ['http://api.test/api/v1/gamification/me', 'GET'],
      ['http://api.test/api/v1/gamification/athlete/a1', 'GET'],
      ['http://api.test/api/v1/gamification/coach/k1/seen', 'POST'],
      ['http://api.test/api/v1/gamification/athletes/a1/insights', 'GET'],
      ['http://api.test/api/v1/leaderboards', 'GET'],
      ['http://api.test/api/v1/leaderboards/ATH_XP?scopeLevel=district&sex=F', 'GET'],
    ]);
  });

  it('reads dashboards and runs the report centre, workbench and exports', async () => {
    const { client, fetch } = setup(() => json(200, {}));
    await client.dashboards.summary({ level: 'district', id: 'd1', period: '2026-Q3' });
    await client.dashboards.savedViews.create({ name: 'Coverage', path: '/dashboard' });
    await client.dashboards.facilities.inspect('f1', { inspectedOn: '2026-12-01', condition: 'poor' });
    await client.dashboards.dataQuality.issues({ status: 'open', severity: 'high' });
    await client.dashboards.dataQuality.act('q1', { action: 'retest_requested', note: 'Re-time it' });
    await client.dashboards.reports.generate({ kind: 'institution_monthly', subjectId: 'i1' });
    await client.dashboards.reports.unschedule('s1');
    await client.dashboards.exports.request({ dataset: 'athletes', format: 'xlsx' });
    await client.dashboards.exports.decide('x1', { decision: 'approve' });
    expect(fetch.mock.calls.map((c) => [c[0], c[1]?.method ?? 'GET'])).toEqual([
      ['http://api.test/api/v1/dashboards/summary?level=district&id=d1&period=2026-Q3', 'GET'],
      ['http://api.test/api/v1/saved-views', 'POST'],
      ['http://api.test/api/v1/facilities/f1/inspections', 'POST'],
      ['http://api.test/api/v1/data-quality/issues?status=open&severity=high', 'GET'],
      ['http://api.test/api/v1/data-quality/issues/q1/action', 'POST'],
      ['http://api.test/api/v1/reports', 'POST'],
      ['http://api.test/api/v1/report-schedules/s1', 'DELETE'],
      ['http://api.test/api/v1/exports', 'POST'],
      ['http://api.test/api/v1/exports/x1/decision', 'POST'],
    ]);
  });

  it('exposes the rule code of a refused registration', async () => {
    const { client, store } = setup(() =>
      json(422, { type: 'x', title: 'Not accepted', status: 422, code: 'possible_duplicate', errorId: 'e' }),
    );
    store.set(tokens(1));
    const err = await client.registry.athletes.create({} as never).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).problem?.code).toBe('possible_duplicate');
  });

  it('sends import files as base64 JSON with the partial-import flag', async () => {
    const { client, store, fetch } = setup(() =>
      json(200, { kind: 'athletes', created: 1, skipped: 0, records: [] }),
    );
    store.set(tokens(1));
    await client.registry.import.commit('athletes', { filename: 'a.csv', contentBase64: 'YQ==' }, true);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('http://api.test/api/v1/registry/import/athletes/commit');
    expect(JSON.parse(init!.body as string)).toEqual({
      filename: 'a.csv',
      contentBase64: 'YQ==',
      acceptPartial: true,
    });
  });
});

describe('training calls', () => {
  it('saves a session by PUT on its own id and passes filters as query strings', async () => {
    const { client, store, fetch } = setup(() => json(200, {}));
    store.set(tokens(1));
    await client.training.sessions.save('0190-s', {
      squadId: 'q1',
      sessionDate: '2026-12-01',
      actualMinutes: 90,
      squadRpe: 6,
      typeTags: [],
      source: 'manual',
      marks: [{ athleteId: 'a1', status: 'absent', reason: null, rpe: null }],
    } as never);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('http://api.test/api/v1/training/sessions/0190-s');
    expect(init!.method).toBe('PUT');
    expect(JSON.parse(String(init!.body)).marks).toHaveLength(1);

    await client.training.sessions.list({ approval: 'pending', squadId: undefined });
    expect(fetch.mock.calls[1]![0]).toBe('http://api.test/api/v1/training/sessions?approval=pending');
    await client.training.injuries.list({ open: true, athleteId: 'a1' });
    expect(fetch.mock.calls[2]![0]).toBe('http://api.test/api/v1/injuries?open=true&athleteId=a1');
    await client.training.summary.squad('q1', 8);
    expect(fetch.mock.calls[3]![0]).toBe('http://api.test/api/v1/training/summary/squads/q1?weeks=8');
    await client.training.sessions.decide('s1', 'rejected', '');
    expect(JSON.parse(String(fetch.mock.calls[4]![1]!.body))).toEqual({ decision: 'rejected' });
  });
});

describe('narrative and video calls', () => {
  it('drafts, edits and decides narratives, and sends pose signals for measurement', async () => {
    const { client, store, fetch } = setup(() => json(200, {}));
    store.set(tokens(1));
    await client.narratives.forReport({ kind: 'institution_report', subjectId: 'i1', period: '2026-11' });
    expect(fetch.mock.calls[0]![0]).toBe(
      'http://api.test/api/v1/narratives?kind=institution_report&subjectId=i1&period=2026-11',
    );
    await client.narratives.decide('n1', { decision: 'approve', text: 'Final' });
    expect(fetch.mock.calls[1]![0]).toBe('http://api.test/api/v1/narratives/n1/decision');
    expect(JSON.parse(String(fetch.mock.calls[1]![1]!.body))).toEqual({ decision: 'approve', text: 'Final' });
    await client.narratives.edit('n1', 'Better');
    expect(fetch.mock.calls[2]![1]!.method).toBe('PATCH');
    await client.video.analyse('v1', { signal: [0, null, 1], modelVersion: 'm' });
    expect(fetch.mock.calls[3]![0]).toBe('http://api.test/api/v1/videos/v1/analyses');
    expect(JSON.parse(String(fetch.mock.calls[3]![1]!.body)).signal).toEqual([0, null, 1]);
    await client.video.confirm('v1', 'a1');
    expect(fetch.mock.calls[4]![0]).toBe('http://api.test/api/v1/videos/v1/analyses/a1/confirm');
  });
});

describe('portal, governance and admin calls', () => {
  it('withdraws consent, files requests and grievances, and edits master data and flags', async () => {
    const { client, store, fetch } = setup(() => json(200, {}));
    store.set(tokens(1));
    const url = (i: number) => fetch.mock.calls[i]![0];
    const sent = (i: number) => fetch.mock.calls[i]![1]!;
    await client.portal.withdrawConsent('a1', ['video']);
    expect(url(0)).toBe('http://api.test/api/v1/portal/athletes/a1/consents/withdraw');
    expect(JSON.parse(String(sent(0).body))).toEqual({ purposes: ['video'] });
    await client.governance.requests.file({ kind: 'correction', athleteId: 'a1', details: 'Wrong surname' });
    expect(url(1)).toBe('http://api.test/api/v1/privacy/requests');
    await client.governance.consents({ purpose: 'video', withdrawn: false });
    expect(url(2)).toBe('http://api.test/api/v1/privacy/consents?purpose=video&withdrawn=false');
    await client.governance.grievances.resolve('g1', 'Fixed');
    expect(url(3)).toBe('http://api.test/api/v1/grievances/g1/resolve');
    await client.admin.master.update('benchmarks', 'b1', { value: 2 }, 'Revised');
    expect(url(4)).toBe('http://api.test/api/v1/admin/master/benchmarks/b1');
    expect(sent(4).method).toBe('PATCH');
    expect(JSON.parse(String(sent(4).body))).toEqual({ values: { value: 2 }, reason: 'Revised' });
    await client.admin.flags.set('video_measurement', 'i1', null, 'Back to default');
    expect(url(5)).toBe('http://api.test/api/v1/admin/flags/video_measurement/institutions/i1');
    expect(sent(5).method).toBe('PUT');
    await client.admin.audit.search({ action: 'consent.', from: '2026-12-01' });
    expect(url(6)).toBe('http://api.test/api/v1/admin/audit?action=consent.&from=2026-12-01');
  });
});
