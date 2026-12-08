import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CaseDetail, CaseSummary } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';
import { sortInbox } from './InboxPage';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const K1 = '0190a000-0000-7000-8000-0000000000a1';
const K2 = '0190a000-0000-7000-8000-0000000000a2';
const K3 = '0190a000-0000-7000-8000-0000000000a3';
const ASHA = '0190a000-0000-7000-8000-0000000000e1';

const summary = (over: Partial<CaseSummary> = {}): CaseSummary => ({
  id: K1,
  type: 'absence',
  state: 'new',
  severity: 'medium',
  subjectType: 'athlete',
  subjectId: ASHA,
  athleteId: ASHA,
  athleteName: 'Asha Verma',
  athleteNameHi: 'आशा वर्मा',
  humanId: 'UP-ATH-000017',
  institutionId: null,
  institutionName: null,
  institutionNameHi: null,
  typeName: 'Absence streak or attendance drop',
  typeNameHi: 'लगातार अनुपस्थिति',
  reasonEn: 'Absent from 3 sessions in a row without a reason.',
  reasonHi: 'बिना कारण लगातार 3 सत्रों में अनुपस्थित।',
  ownerUserId: null,
  ownerName: 'Ravi Kumar',
  ownerRole: 'coach',
  escalationLevel: 0,
  deadlineAt: '2026-12-12T00:00:00.000Z',
  snoozedUntil: null,
  outcomeCode: null,
  dismissReasonCode: null,
  usefulness: null,
  createdAt: '2026-12-05T00:00:00.000Z',
  closedAt: null,
  version: 1,
  repeats: 0,
  overdue: false,
  ...over,
});

const detail = (over: Partial<CaseDetail> = {}): CaseDetail => ({
  ...summary(),
  evidence: { streak: 3 },
  ruleVersion: 2,
  definitionEn: 'Raised when an athlete misses sessions in a row.',
  definitionHi: 'जब खिलाड़ी लगातार सत्र छोड़ता है।',
  hasFollowUpResult: false,
  maxSnoozeDays: 30,
  events: [
    {
      id: 'e1',
      kind: 'opened',
      fromState: null,
      toState: 'new',
      note: null,
      data: null,
      byName: null,
      at: '2026-12-05T04:00:00.000Z',
    },
  ],
  interventions: [],
  ...over,
});

const base = (caps: Record<string, string> = { 'cases.manage': 'own' }) => ({
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
  'GET /me': () => ({ status: 200, body: meFor('coach', caps) }),
  'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
  'GET /registry/lookups': () => ({
    status: 200,
    body: {
      sports: [],
      divisions: [],
      districts: [],
      blocks: [],
      facilityTypes: [],
      reasonCodes: {
        case_outcome: [
          { code: 'recovered', labelEn: 'Recovered', labelHi: 'सुधर गया' },
          { code: 'improved', labelEn: 'Improved', labelHi: 'बेहतर' },
        ],
        dismiss_reason: [{ code: 'false_alarm', labelEn: 'False alarm', labelHi: 'गलत अलर्ट' }],
        snooze_reason: [{ code: 'exams', labelEn: 'Exams', labelHi: 'परीक्षा' }],
        intervention_type: [{ code: 'extra_coaching', labelEn: 'Extra coaching', labelHi: 'अतिरिक्त कोचिंग' }],
      },
      consentNotice: null,
      institutionTypes: [],
      employmentTypes: [],
      facilityConditions: [],
    },
  }),
});

describe('case inbox', () => {
  it('preserves a shared queue filter when opening a case and returning to its list', async () => {
    const seen: URL[] = [];
    const api = fakeApi(
      {
        ...base(),
        'GET /cases': (_body, url) => {
          seen.push(url);
          return { status: 200, body: [summary()] };
        },
        [`GET /cases/${K1}`]: () => ({ status: 200, body: detail() }),
      },
      { signedIn: true },
    );
    const { router } = renderApp(api.client, '/alerts?state=closed&type=absence&mine=1');
    const list = await screen.findByTestId('case-list');
    expect(seen[0]?.searchParams.get('state')).toBe('closed');
    expect(seen[0]?.searchParams.get('mine')).toBe('true');
    await userEvent.click(within(list).getByRole('link'));
    expect(router.state.location.search).toBe('?state=closed&type=absence&mine=1');
    const back = screen.getByRole('link', { name: 'Back' });
    expect(back).toHaveAttribute('href', '/alerts?state=closed&type=absence&mine=1');
    await userEvent.click(back);
    expect(router.state.location.pathname).toBe('/alerts');
    expect(router.state.location.search).toBe('?state=closed&type=absence&mine=1');
  });

  it('puts overdue cases first, then the soonest deadline', () => {
    const rows = sortInbox([
      summary({ id: K1, deadlineAt: '2026-12-20T00:00:00.000Z' }),
      summary({ id: K2, deadlineAt: '2026-12-10T00:00:00.000Z' }),
      summary({ id: K3, deadlineAt: '2026-12-25T00:00:00.000Z', overdue: true }),
    ]);
    expect(rows.map((r) => r.id)).toEqual([K3, K2, K1]);
  });

  it('lists cases with their deadline and opens one with why it was raised', async () => {
    const api = fakeApi(
      {
        ...base(),
        'GET /cases': () => ({
          status: 200,
          body: [
            summary({ id: K1, deadlineAt: '2026-12-20T00:00:00.000Z' }),
            summary({
              id: K2,
              athleteName: 'Vikram Yadav',
              deadlineAt: '2026-12-01T00:00:00.000Z',
              overdue: true,
              repeats: 2,
            }),
          ],
        }),
        [`GET /cases/${K2}`]: () => ({
          status: 200,
          body: detail({ id: K2, athleteName: 'Vikram Yadav', overdue: true }),
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, '/alerts');
    const list = await screen.findByTestId('case-list');
    const items = within(list).getAllByRole('link');
    expect(items[0]).toHaveTextContent('Vikram Yadav');
    expect(items[0]).toHaveTextContent('Overdue');
    expect(items[0]).toHaveTextContent('Fired again 2 times while open');
    await userEvent.click(items[0]!);
    expect(await screen.findByText('Absent from 3 sessions in a row without a reason.')).toBeInTheDocument();
    expect(screen.getByText('streak')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open athlete profile' })).toHaveAttribute(
      'href',
      `/athletes/${ASHA}`,
    );
  });
});

describe('case actions', () => {
  it('acknowledges a new case with its version', async () => {
    const api = fakeApi(
      {
        ...base(),
        'GET /cases': () => ({ status: 200, body: [summary()] }),
        [`GET /cases/${K1}`]: () => ({ status: 200, body: detail() }),
        [`POST /cases/${K1}/transition`]: () => ({
          status: 200,
          body: { id: K1, state: 'acknowledged', version: 2 },
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, `/alerts/${K1}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Acknowledge' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.path === `/cases/${K1}/transition`)?.body).toEqual({
        to: 'acknowledged',
        version: 1,
      }),
    );
  });

  it('needs an outcome to resolve, and offers "Recovered" only with a follow-up result', async () => {
    const api = fakeApi(
      {
        ...base(),
        'GET /cases': () => ({ status: 200, body: [summary({ state: 'action_planned', version: 3 })] }),
        [`GET /cases/${K1}`]: () => ({ status: 200, body: detail({ state: 'action_planned', version: 3 }) }),
        [`POST /cases/${K1}/transition`]: () => ({
          status: 200,
          body: { id: K1, state: 'resolved', version: 4 },
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, `/alerts/${K1}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Resolve' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Resolve' }));
    expect(within(dialog).getByText('Required')).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: 'Recovered' })).toBeDisabled();
    await userEvent.selectOptions(within(dialog).getByLabelText(/Outcome/), 'improved');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Resolve' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.path === `/cases/${K1}/transition`)?.body).toEqual({
        to: 'resolved',
        version: 3,
        outcomeCode: 'improved',
      }),
    );
  });

  it('snoozes with a reason, and says when someone else changed the case', async () => {
    const api = fakeApi(
      {
        ...base(),
        'GET /cases': () => ({ status: 200, body: [summary()] }),
        [`GET /cases/${K1}`]: () => ({ status: 200, body: detail() }),
        [`POST /cases/${K1}/snooze`]: () => ({
          status: 412,
          body: { type: 'x', title: 'Precondition failed', status: 412, errorId: 'e' },
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client, `/alerts/${K1}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Snooze' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText(/Reason/), 'exams');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Snooze' }));
    expect(await screen.findByText(/Someone else changed this case/)).toBeInTheDocument();
    const sent = api.calls.find((c) => c.path === `/cases/${K1}/snooze`)?.body as {
      reasonCode: string;
      version: number;
    };
    expect(sent).toMatchObject({ reasonCode: 'exams', version: 1 });
  });
});

describe('notifications', () => {
  it('shows the unread count on the bell and saves channel preferences', async () => {
    const api = fakeApi(
      {
        ...base(),
        'GET /notifications': () => ({
          status: 200,
          body: {
            items: [
              {
                id: 'n1',
                template: 'case_opened',
                title: 'New case: Absence',
                body: 'Asha Verma',
                link: `/alerts/${K1}`,
                createdAt: '2026-12-07T04:00:00.000Z',
                readAt: null,
              },
            ],
            unread: 1,
          },
        }),
        'GET /notifications/preferences': () => ({
          status: 200,
          body: { push: true, sms: false, whatsapp: false, digest: true },
        }),
        'PUT /notifications/preferences': (b) => ({ status: 200, body: b }),
      },
      { signedIn: true },
    );
    renderApp(api.client, '/notifications');
    expect(await screen.findByRole('button', { name: 'Notifications: 1 unread' })).toBeInTheDocument();
    expect(await screen.findByText('New case: Absence')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('switch', { name: 'SMS (held during quiet hours)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.method === 'PUT')?.body).toEqual({
        push: true,
        sms: true,
        whatsapp: false,
        digest: true,
      }),
    );
  });
});

describe('what works (FR-ANL-12, P21-T09)', () => {
  it('shows the outcome shares with sample sizes, hides small groups and warns it is descriptive', async () => {
    const asked: string[] = [];
    const api = fakeApi(
      {
        ...base({ 'cases.manage': 'dist' }),
        'GET /registry/lookups': () => ({
          status: 200,
          body: {
            sports: [{ id: 's1', code: 'ATH', name: 'Athletics', nameHi: 'एथलेटिक्स', category: 'individual' }],
            divisions: [],
            districts: [],
            blocks: [],
            facilityTypes: [],
            reasonCodes: {
              intervention_type: [
                { code: 'technique', labelEn: 'Technique work', labelHi: 'तकनीक पर काम' },
                { code: 'nutrition', labelEn: 'Nutrition referral', labelHi: 'पोषण रेफ़रल' },
              ],
            },
          },
        }),
        'GET /alerts/what-works': () => {
          asked.push('what-works');
          return {
            status: 200,
            body: {
              minCases: 5,
              lookbackDays: 730,
              cells: [
                {
                  typeCode: 'nutrition',
                  sport: 'ATH',
                  ageBand: 'U14',
                  cases: 3,
                  improvedShare: null,
                  medianDays: null,
                  suppressed: true,
                },
                {
                  typeCode: 'technique',
                  sport: 'ATH',
                  ageBand: 'U14',
                  cases: 8,
                  improvedShare: 0.625,
                  medianDays: 21,
                  suppressed: false,
                },
              ],
            },
          };
        },
      },
      { signedIn: true },
    );
    renderApp(api.client, '/alerts/what-works');
    expect(await screen.findByRole('heading', { name: 'What works', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(
      'These numbers alone cannot tell us whether the support caused the improvement',
    );
    const table = await screen.findByRole('table', { name: 'What works' });
    const technique = within(table).getByText('Technique work').closest('tr')!;
    expect(within(technique).getByText('8')).toBeInTheDocument();
    expect(within(technique).getByText('63%')).toBeInTheDocument();
    expect(within(technique).getByText('21')).toBeInTheDocument();
    const nutrition = within(table).getByText('Nutrition referral').closest('tr')!;
    expect(within(nutrition).getByText('Too few cases to show')).toBeInTheDocument();
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
  });
});
