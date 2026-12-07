import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Narrative } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp, renderWithProviders } from '../../test/render';
import { AthleteSummaryTab } from './AthleteSummaryTab';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const ATHLETE = '0190a000-0000-7000-8000-00000000a001';
const INST = '0190a000-0000-7000-8000-00000000f001';

const draft: Narrative = {
  id: '0190a000-0000-7000-8000-00000000n001',
  kind: 'athlete_summary',
  subjectType: 'athlete',
  subjectId: ATHLETE,
  lang: 'en',
  period: '2026-11',
  text: "Asha Verma's attendance in November 2026 was 82% across 17 training sessions.",
  draftText: "Asha Verma's attendance in November 2026 was 82% across 17 training sessions.",
  edited: false,
  generator: 'template',
  model: null,
  grounded: true,
  fallback: 'ungrounded',
  unsupported: ['431'],
  status: 'draft',
  maxWords: 12,
  approvedBy: null,
  approvedAt: null,
  createdAt: '2026-12-02T05:00:00.000Z',
};

const base = (caps: Record<string, string>, role: Parameters<typeof meFor>[0] = 'institution_head') => ({
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
  'GET /me': () => ({ status: 200, body: meFor(role, caps) }),
  'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
});

describe('narrative approval (P18-T02)', () => {
  it('shows why the template was used, counts words while editing and approves the edited text', async () => {
    const decided: unknown[] = [];
    const { client } = fakeApi(
      {
        ...base({ 'athletes.view': 'inst', 'narratives.approve': 'inst' }),
        [`GET /athletes/${ATHLETE}/narratives`]: () => ({ status: 200, body: [draft] }),
        [`POST /narratives/${draft.id}/decision`]: (b) => {
          decided.push(b);
          return { status: 200, body: { ...draft, status: 'approved' } };
        },
      },
      { signedIn: true },
    );
    renderWithProviders(<AthleteSummaryTab athleteId={ATHLETE} />, { client });
    expect(
      await screen.findByText('The AI draft used figures not in the data (431), so the template was used.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Awaiting review')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Edit wording' }));
    const box = screen.getByLabelText('Edit wording');
    expect(screen.getByText('12 of 12 words')).toBeInTheDocument();
    await userEvent.type(box, ' Well done.');
    expect(screen.getByText('Keep it to 12 words')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    await userEvent.clear(box);
    await userEvent.type(box, 'Attendance was 82% across 17 sessions.');
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decided).toHaveLength(1));
    expect(decided[0]).toEqual({ decision: 'approve', text: 'Attendance was 82% across 17 sessions.' });
    expect(
      await screen.findByText('Approved. Guardians and the athlete can now read it.'),
    ).toBeInTheDocument();
  });

  it('shows a guardian only the approved text, labelled as AI-drafted and reviewed', async () => {
    const approved: Narrative = {
      ...draft,
      generator: 'llm',
      fallback: null,
      draftText: null,
      status: 'approved',
      approvedBy: { name: 'Ravi Kumar', nameHi: null },
      approvedAt: '2026-12-03T05:00:00.000Z',
    };
    const { client } = fakeApi(
      {
        ...base({ 'athletes.view': 'self', 'portal.view': 'self' }, 'guardian'),
        [`GET /athletes/${ATHLETE}/narratives`]: () => ({ status: 200, body: [approved] }),
      },
      { signedIn: true },
    );
    renderWithProviders(<AthleteSummaryTab athleteId={ATHLETE} />, { client });
    expect(await screen.findByText(approved.text)).toBeInTheDocument();
    expect(screen.getByText('AI-drafted, reviewed by Ravi Kumar on 03-12-2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Draft summary' })).toBeNull();
  });
});

describe('report narratives (P18-T03)', () => {
  it('drafts the institution narrative for the chosen month', async () => {
    const posted: unknown[] = [];
    const reportDraft = {
      ...draft,
      kind: 'institution_report',
      subjectId: INST,
      fallback: null,
      maxWords: 200,
    };
    const { client } = fakeApi(
      {
        ...base({ 'narratives.approve': 'inst', 'institutions.view': 'inst' }),
        'GET /registry/lookups': () => ({
          status: 200,
          body: {
            sports: [],
            divisions: [],
            districts: [],
            blocks: [],
            facilityTypes: [],
            reasonCodes: {},
            consentNotice: null,
            institutionTypes: [],
          },
        }),
        'GET /narratives': () => ({ status: 200, body: posted.length ? [reportDraft] : [] }),
        'POST /narratives': (b) => {
          posted.push(b);
          return { status: 201, body: reportDraft };
        },
      },
      { signedIn: true },
    );
    renderApp(client, `/narratives?kind=institution_report&subjectId=${INST}&period=2026-11`);
    expect(
      await screen.findByText('No summaries yet. Draft one for the last complete month.'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Draft summary' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({ kind: 'institution_report', subjectId: INST, lang: 'en', period: '2026-11' });
    expect(await screen.findByText(draft.text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
  });
});
