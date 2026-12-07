import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ExtractedRow, Extraction } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const COMP = '0190a000-0000-7000-8000-0000000000c1';
const SPORT = '0190a000-0000-7000-8000-0000000000c2';
const EVENT = '0190a000-0000-7000-8000-0000000000c3';
const JOB = '0190a000-0000-7000-8000-0000000000c4';
const ASHA = '0190a000-0000-7000-8000-0000000000e1';
const R1 = '0190a000-0000-7000-8000-0000000000f1';
const R2 = '0190a000-0000-7000-8000-0000000000f2';

const competition = (over: Record<string, unknown> = {}) => ({
  id: COMP,
  name: 'District Athletics Meet',
  nameHi: null,
  organiser: 'DSO Lucknow',
  level: 'district',
  stream: 'open',
  sportId: SPORT,
  sportCode: 'ATH',
  sportName: 'Athletics',
  sportNameHi: 'एथलेटिक्स',
  headToHead: false,
  ageCategories: ['U16'],
  startOn: '2026-11-10',
  endOn: '2026-11-11',
  venue: 'KD Singh Babu Stadium',
  districtId: null,
  districtName: 'Lucknow',
  status: 'approved',
  proposedBy: null,
  version: 1,
  results: 0,
  canDecide: false,
  ...over,
});

const base = (role: Parameters<typeof meFor>[0], caps: Record<string, string>) => ({
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
  'GET /me': () => ({ status: 200, body: meFor(role, caps) }),
  'GET /registry/lookups': () => ({
    status: 200,
    body: {
      sports: [{ id: SPORT, code: 'ATH', name: 'Athletics', nameHi: 'एथलेटिक्स', category: 'individual' }],
      divisions: [],
      districts: [],
      blocks: [],
      facilityTypes: [],
      reasonCodes: {},
      consentNotice: null,
      institutionTypes: [],
      employmentTypes: [],
      facilityConditions: [],
    },
  }),
});

describe('competition calendar', () => {
  it('lists competitions and lets a coach propose one', async () => {
    const api = fakeApi(
      {
        ...base('coach', { 'competitions.view': 'own', 'competitions.manage': 'own' }),
        'GET /competitions': () => ({ status: 200, body: [competition({ results: 12 })] }),
      },
      { signedIn: true },
    );
    renderApp(api.client, '/competitions');
    const link = await screen.findByRole('link', { name: 'District Athletics Meet' });
    expect(link).toHaveAttribute('href', `/competitions/${COMP}`);
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Propose competition' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add competition' })).not.toBeInTheDocument();
  });
});

describe('results grid', () => {
  it('refuses to save a row without an athlete or a value', async () => {
    const api = fakeApi(
      {
        ...base('coach', { 'competitions.view': 'own', 'competitions.manage': 'own' }),
        [`GET /competitions/${COMP}`]: () => ({ status: 200, body: competition() }),
        [`GET /competitions/${COMP}/results`]: () => ({ status: 200, body: [] }),
        'GET /sport-events': () => ({
          status: 200,
          body: [
            {
              id: EVENT,
              sportId: SPORT,
              code: '100M',
              name: '100 m',
              nameHi: '100 मीटर',
              unit: 's',
              direction: 'lower',
            },
          ],
        }),
      },
      { signedIn: true },
    );
    const user = userEvent.setup();
    renderApp(api.client, `/competitions/${COMP}`);
    await user.click(await screen.findByRole('button', { name: 'Enter results' }));
    await user.click(screen.getByRole('button', { name: 'Save all results' }));
    await waitFor(() => expect(document.querySelector('tr[aria-invalid="true"]')).not.toBeNull());
    expect(api.calls.some((c) => c.path.endsWith('/results/batch'))).toBe(false);
  });
});

describe('extraction review', () => {
  const rows: ExtractedRow[] = [
    {
      rowNo: 1,
      name: 'ASHA DEVI',
      dob: '2011-03-04',
      institution: 'GIC Lucknow',
      event: '100 m',
      performance: 12.84,
      rank: 1,
      medal: 'gold',
      match: { athleteId: ASHA, humanId: 'UPA-26-000001-1', name: 'Asha Devi', score: 0.96 },
      status: 'pending',
    },
    { rowNo: 2, name: 'Unknown Runner', performance: 13.5, rank: 2, match: null, status: 'pending' },
  ];

  function jobServer() {
    let job: Extraction = {
      id: JOB,
      competitionId: COMP,
      fileName: 'results.pdf',
      status: 'reviewing',
      extractor: 'claude',
      rows: rows.map((r) => ({ ...r })),
      error: null,
      createdAt: '2026-11-12T05:00:00.000Z',
      completedAt: null,
      events: [{ id: EVENT, code: '100M', name: '100 m', nameHi: '100 मीटर', unit: 's' }],
    };
    return fakeApi(
      {
        ...base('coach', { 'competitions.view': 'own', 'competitions.manage': 'own' }),
        [`GET /extractions/${JOB}`]: () => ({ status: 200, body: job }),
        [`PATCH /extractions/${JOB}/rows/1`]: (body) => {
          const b = body as { status: ExtractedRow['status']; athleteId?: string; eventId?: string };
          job = {
            ...job,
            rows: job.rows.map((r) =>
              r.rowNo === 1
                ? { ...r, status: b.status, corrected: { athleteId: b.athleteId, eventId: b.eventId } }
                : r,
            ),
          };
          return { status: 200, body: job };
        },
        [`PATCH /extractions/${JOB}/rows/2`]: (body) => {
          job = {
            ...job,
            rows: job.rows.map((r) =>
              r.rowNo === 2 ? { ...r, status: (body as { status: 'rejected' }).status } : r,
            ),
          };
          return { status: 200, body: job };
        },
        [`POST /extractions/${JOB}/complete`]: () => ({ status: 200, body: { created: 1, ids: [R1] } }),
      },
      { signedIn: true },
    );
  }

  it('saves only after every row is confirmed or rejected', async () => {
    const api = jobServer();
    const user = userEvent.setup();
    renderApp(api.client, `/competitions/${COMP}/extractions/${JOB}`);
    const first = await screen.findByLabelText('1. ASHA DEVI');
    expect(within(first).getByText('Asha Devi')).toBeInTheDocument();
    expect(within(first).getByText(/96% match/)).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save 0 confirmed results' });
    expect(save).toBeDisabled();

    // Confirming needs the event; the suggested athlete is already chosen.
    const confirm = within(first).getByRole('button', { name: 'Confirm' });
    expect(confirm).toBeDisabled();
    await user.selectOptions(within(first).getByRole('combobox', { name: 'Event 1' }), EVENT);
    await user.click(confirm);
    const patch = await until(() =>
      api.calls.find((c) => c.method === 'PATCH' && c.path.endsWith('/rows/1')),
    );
    expect(patch.body).toMatchObject({
      status: 'confirmed',
      athleteId: ASHA,
      eventId: EVENT,
      performance: 12.84,
      rank: 1,
    });

    const second = screen.getByLabelText('2. Unknown Runner');
    expect(within(second).getByText('No match. Choose the athlete or reject the row.')).toBeInTheDocument();
    await user.click(within(second).getByRole('button', { name: 'Reject' }));
    const enabled = await screen.findByRole('button', { name: 'Save 1 confirmed results' });
    await waitFor(() => expect(enabled).toBeEnabled());
    await user.click(enabled);
    await until(() =>
      api.calls.find((c) => c.method === 'POST' && c.path === `/extractions/${JOB}/complete`),
    );
  });
});

describe('verification queue', () => {
  const result = (id: string, nameEn: string) => ({
    id,
    competitionId: COMP,
    competitionName: 'District Athletics Meet',
    competitionNameHi: null,
    level: 'district',
    startOn: '2026-11-10',
    athleteId: ASHA,
    humanId: 'UPA-26-000001-1',
    nameEn,
    nameHi: null,
    sex: 'F',
    eventId: EVENT,
    eventCode: '100M',
    eventName: '100 m',
    eventNameHi: '100 मीटर',
    ageCategory: 'U16',
    round: 'final',
    performance: 12.84,
    unit: 's',
    rank: 1,
    medal: 'gold',
    fieldSize: null,
    verification: 'evidence_attached',
    hasEvidence: true,
    normalised: null,
    source: 'manual',
    superseded: 0,
    supersedesId: null,
    version: 1,
    weight: 0.5,
  });

  it('verifies the selected results together and reports the skipped ones', async () => {
    const api = fakeApi(
      {
        ...base('district_officer', { 'competitions.view': 'dist', 'results.verify': 'dist' }),
        'GET /competition-results/queue': () => ({
          status: 200,
          body: [result(R1, 'Asha Devi'), result(R2, 'Ravi Kumar')],
        }),
        'POST /competition-results/verification': () => ({
          status: 200,
          body: {
            verified: 1,
            results: [
              { id: R1, status: 'done' },
              { id: R2, status: 'skipped', reason: 'already_decided' },
            ],
          },
        }),
      },
      { signedIn: true },
    );
    const user = userEvent.setup();
    renderApp(api.client, '/competitions/verification');
    const verify = await screen.findByRole('button', { name: 'Verify selected' });
    expect(verify).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Select all' }));
    await user.click(verify);
    const post = await until(() => api.calls.find((c) => c.path === '/competition-results/verification'));
    expect(post.body).toEqual({ ids: [R1, R2], decision: 'verified' });
    expect(await screen.findByText(/1 skipped/)).toBeInTheDocument();
  });
});

/** Waits until `fn` returns a value (saves are async). */
async function until<T>(fn: () => T | undefined): Promise<T> {
  let out: T | undefined;
  await waitFor(() => {
    out = fn();
    if (out === undefined) throw new Error('not yet');
  });
  return out!;
}
