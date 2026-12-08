import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PortalAthlete, PortalView } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const ATH = '0190a000-0000-7000-8000-00000000f0a1';

const athlete: PortalAthlete = {
  id: ATH,
  humanId: 'UPA-2026-000123-7',
  nameEn: 'Asha Verma',
  nameHi: 'आशा वर्मा',
  institutionName: 'Kanpur Stadium',
  institutionNameHi: null,
  consentPurposes: ['development_monitoring', 'video'],
};

const view: PortalView = {
  athlete: {
    id: ATH,
    humanId: athlete.humanId,
    nameEn: 'Asha Verma',
    nameHi: 'आशा वर्मा',
    age: 14,
    sportName: 'Athletics',
    sportNameHi: null,
    institutionName: 'Kanpur Stadium',
    institutionNameHi: null,
    coach: { nameEn: 'Ravi Kumar', nameHi: null },
    squad: 'U14 Sprints',
  },
  status: { status: 'on_track', reason: null, cycleEnd: '2026-11-30' },
  metrics: [],
  tests: [
    {
      testCode: 'SPRINT_30M',
      nameEn: '30 m sprint',
      nameHi: '30 मी दौड़',
      unit: 's',
      decimals: 2,
      value: 4.82,
      percentile: 78,
    },
  ],
  goals: [],
  nextTarget: null,
  upcomingTests: [],
  upcomingCompetitions: [],
  summaries: [],
  gamification: null,
  wellness: { enabled: false, lastCheckinOn: null },
  withdrawalEffectHours: 24,
  contact: {
    name: 'Kanpur Stadium',
    nameHi: null,
    address: null,
    head: { title: 'Head', titleHi: null, name: 'S. Mishra', nameHi: null, phone: '9876543210' },
  },
};

const setup = (role: 'guardian' | 'athlete', v: PortalView = view, children = [athlete]) => {
  const withdrawn: unknown[] = [];
  const caps: Record<string, string> = { 'portal.view': 'self', 'grievances.submit': 'self' };
  if (role === 'guardian') caps['consent.manage'] = 'self';
  const api = fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({ status: 200, body: meFor(role, caps) }),
      'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
      'GET /portal/athletes': () => ({ status: 200, body: children }),
      [`GET /portal/athletes/${ATH}`]: () => ({ status: 200, body: v }),
      [`POST /portal/athletes/${ATH}/consents/withdraw`]: (b) => {
        withdrawn.push(b);
        return { status: 200, body: { purposes: ['development_monitoring'] } };
      },
      'GET /grievances': () => ({ status: 200, body: [] }),
      'GET /privacy/requests': () => ({ status: 200, body: [] }),
      'GET /registry/lookups': () => ({
        status: 200,
        body: {
          reasonCodes: {
            grievance_category: [{ code: 'data_error', labelEn: 'Wrong data', labelHi: 'गलत डेटा' }],
          },
        },
      }),
    },
    { signedIn: true },
  );
  return { ...api, withdrawn };
};

describe('family notification destinations', () => {
  it.each([
    ['requests', '/privacy/requests'],
    ['grievances', '/grievances'],
  ])('opens %s for the linked child', async (section, endpoint) => {
    const second = { ...athlete, id: '0190a000-0000-7000-8000-00000000f0a2', nameEn: 'Second child' };
    const api = setup('guardian', view, [athlete, second]);
    renderApp(api.client, `/portal/${section}?athlete=${second.id}`);
    expect(await screen.findByRole('combobox', { name: /child/i })).toHaveValue(second.id);
    await waitFor(() => expect(api.calls.some((c) => c.path === endpoint)).toBe(true));
    expect(api.calls.some((c) => c.path.startsWith('/portal/athletes/'))).toBe(false);
  });

  it('does not open a form for another child if the linked athlete is unavailable', async () => {
    const api = setup('guardian');
    renderApp(api.client, '/portal/requests?athlete=unavailable');
    expect(await screen.findByText('This athlete is unavailable in your portal.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.path === '/privacy/requests')).toBe(false);
  });
});

describe('profile corrections (FR-REG-10, P21-T07)', () => {
  it('lets a guardian ask for a date of birth correction and shows it waiting', async () => {
    const user = userEvent.setup();
    const sent: unknown[] = [];
    const mine: unknown[] = [];
    const api = fakeApi(
      {
        'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
        'GET /me': () => ({
          status: 200,
          body: meFor('guardian', { 'portal.view': 'self', 'corrections.request': 'self' }),
        }),
        'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
        'GET /portal/athletes': () => ({ status: 200, body: [athlete] }),
        [`GET /portal/athletes/${ATH}`]: () => ({ status: 200, body: view }),
        'GET /grievances': () => ({ status: 200, body: [] }),
        'GET /privacy/requests': () => ({ status: 200, body: [] }),
        'GET /registry/lookups': () => ({ status: 200, body: { reasonCodes: {} } }),
        'GET /corrections/fields': () => ({ status: 200, body: ['name_en', 'date_of_birth'] }),
        'GET /corrections': () => ({ status: 200, body: mine }),
        [`POST /athletes/${ATH}/corrections`]: (b) => {
          sent.push(b);
          mine.push({
            id: '0190a000-0000-7000-8000-00000000c001',
            athleteId: ATH,
            athleteHumanId: athlete.humanId,
            athleteName: 'Asha Verma',
            athleteNameHi: null,
            field: 'date_of_birth',
            oldValue: '2012-05-04',
            newValue: '2012-04-05',
            status: 'pending',
            decisionReason: null,
            decidedAt: null,
            createdAt: '2026-12-08T05:00:00Z',
          });
          return { status: 201, body: { id: '0190a000-0000-7000-8000-00000000c001', status: 'pending' } };
        },
      },
      { signedIn: true },
    );
    renderApp(api.client, '/portal');
    const card = await screen.findByRole('region', { name: 'Correct my details' });
    await user.selectOptions(await within(card).findByLabelText(/Detail/), 'date_of_birth');
    const input = within(card).getByLabelText(/Should be/);
    expect(input).toHaveAttribute('type', 'date');
    await user.type(input, '2012-04-05');
    await user.click(within(card).getByRole('button', { name: 'Send for approval' }));
    await waitFor(() => expect(sent).toEqual([{ field: 'date_of_birth', newValue: '2012-04-05' }]));
    expect(await within(card).findByText('Waiting')).toBeInTheDocument();
    expect(within(card).getByText('05-04-2012')).toBeInTheDocument();
  });
});

describe('athlete and guardian portal (P19)', () => {
  it('explains a stalled status in plain words, never as a code', async () => {
    const stalled = {
      ...view,
      status: { status: 'stalled', reason: 'composite_low', cycleEnd: '2026-11-30' },
    };
    const { client } = setup('guardian', stalled as PortalView);
    renderApp(client, '/portal');
    expect(
      await screen.findByText('Progress across the goal tests is well below what was expected.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('composite_low')).not.toBeInTheDocument();
  });

  it('asks before withdrawing a consent purpose and only then sends it', async () => {
    const { client, withdrawn } = setup('guardian');
    renderApp(client, '/portal');
    expect(await screen.findByRole('heading', { name: 'Asha Verma' })).toBeInTheDocument();
    expect(screen.getByText(/better than 78% of athletes your age/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Call 9876543210' })).toHaveAttribute('href', 'tel:9876543210');

    const video = screen.getByRole('switch', { name: /Video recording and analysis/ });
    expect(video).toBeChecked();
    await userEvent.click(video);
    let dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/every device stops within 24 hours/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(withdrawn).toEqual([]);

    await userEvent.click(screen.getByRole('switch', { name: /Video recording and analysis/ }));
    dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => expect(withdrawn).toEqual([{ purposes: ['video'] }]));
  });

  it('shows an athlete what is in force without switches, and files a correction request', async () => {
    const { client, calls } = setup('athlete');
    renderApp(client, '/portal');
    await screen.findByRole('heading', { name: 'Asha Verma' });
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    const consent = screen.getByRole('region', { name: 'Consent' });
    expect(within(consent).getAllByText('In force now')).toHaveLength(2);

    const requests = screen.getByRole('region', { name: 'Data requests' });
    const send = within(requests).getByRole('button', { name: 'Submit request' });
    expect(send).toBeDisabled();
    await userEvent.type(within(requests).getByLabelText(/Details/), 'Date of birth is wrong');
    await userEvent.click(send);
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST' && c.path === '/privacy/requests')?.body).toEqual({
        kind: 'correction',
        athleteId: ATH,
        details: 'Date of birth is wrong',
      }),
    );
  });
});
