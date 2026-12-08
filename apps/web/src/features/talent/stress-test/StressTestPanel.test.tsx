import { beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { i18n, setLanguage } from '../../../lib/i18n';
import { fakeApi, meFor } from '../../../test/fake-api';
import { renderWithProviders } from '../../../test/render';
import { SelectionPage } from '../SelectionPage';
import { StressTestPanel } from './StressTestPanel';
import enLocale from '@khel/i18n/locales/en.json';
import hiLocale from '@khel/i18n/locales/hi.json';
import { SELECTION_ID, RUN_ID, SOURCE_ID, root, reviewPath, setup, run, selection } from './test-fixtures';

const en = enLocale.selectionReview;
const hi = hiLocale.selectionReview;

beforeEach(async () => {
  i18n.addResourceBundle('en', 'translation', { selectionReview: en }, true, true);
  i18n.addResourceBundle('hi', 'translation', { selectionReview: hi }, true, true);
  await i18n.changeLanguage('en');
});

const session = {
  'GET /me': () => ({ status: 200, body: meFor('directorate', { 'talent.review': 'state' }) }),
};
const fixtureApi = (settings = setup(), review = run(), extra: Parameters<typeof fakeApi>[0] = {}) =>
  fakeApi(
    {
      ...session,
      [`GET ${root}/stress-test`]: () => ({ status: 200, body: settings }),
      [`GET ${reviewPath}`]: () => ({ status: 200, body: review }),
      ...extra,
    },
    { signedIn: true },
  );

describe('selection stress test', () => {
  it('is discoverable from the selection header, requires a rubric, and never posts on opening', async () => {
    const api = fixtureApi(setup({ rubric: null, runs: [], canManage: false }), run(), {
      [`GET ${root}`]: () => ({ status: 200, body: selection }),
    });
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/talent/selections/:id" element={<SelectionPage />} />
      </Routes>,
      {
        client: api.client,
        path: `/talent/selections/${SELECTION_ID}`,
      },
    );
    const button = await screen.findByRole('button', { name: 'Stress Test' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(api.calls.some((c) => c.path.endsWith('/stress-test'))).toBe(false);
    await user.click(button);
    await screen.findByRole('region', { name: en.title });
    expect(screen.getByRole('button', { name: en.run })).toBeDisabled();
    expect(screen.queryByRole('button', { name: en.approve })).not.toBeInTheDocument();
    expect(api.calls.filter((c) => c.method !== 'GET')).toEqual([]);
    await user.click(screen.getByRole('button', { name: en.hide }));
    expect(screen.queryByRole('region', { name: en.title })).not.toBeInTheDocument();
  });

  it('lets a manager approve explicit catalog criteria with a reason and revision', async () => {
    const settings = setup({ rubric: null, runs: [] });
    const api = fixtureApi(settings, run(), {
      [`POST ${root}/rubrics`]: () => ({ status: 200, body: { id: RUN_ID } }),
    });
    const user = userEvent.setup();
    renderWithProviders(<StressTestPanel selectionId={SELECTION_ID} />, { client: api.client });
    const criterion = await screen.findByRole('combobox', { name: en.chooseCriterion });
    await user.selectOptions(criterion, '0');
    await user.click(screen.getByRole('button', { name: en.add }));
    expect(screen.getByRole('button', { name: en.approve })).toBeDisabled();
    await user.type(
      screen.getByLabelText(en.approvalReason, { exact: false }),
      'Agreed by the selection panel',
    );
    await user.click(screen.getByRole('button', { name: en.approve }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.path.endsWith('/rubrics'))?.body).toMatchObject({
        expectedRevision: 4,
        reason: 'Agreed by the selection panel',
        rubric: { version: 1, criteria: [{ key: 'speed', basis: 'speed-v1', weight: 1 }] },
      }),
    );
  });

  it('starts a review only on request and labels AI assistance as an internal draft', async () => {
    const review = run({
      mode: 'ai_assisted',
      fallback: null,
      model: 'test-model',
      advice: [
        {
          findingId: 'minimum:01',
          question: 'check_threshold',
          explanation: en.explanation.minimum_not_met,
        },
      ],
    });
    const api = fixtureApi(setup({ runs: [] }), review, {
      [`POST ${root}/stress-tests`]: () => ({ status: 200, body: { id: RUN_ID } }),
    });
    const user = userEvent.setup();
    renderWithProviders(<StressTestPanel selectionId={SELECTION_ID} />, { client: api.client });
    await user.click(await screen.findByRole('button', { name: en.run }));
    expect(await screen.findByText(en.aiMode)).toBeInTheDocument();
    expect(screen.getByText(en.explanation.minimum_not_met)).toBeInTheDocument();
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(1);
    expect(api.calls.find((c) => c.method === 'POST')?.body).toEqual({
      lang: 'en',
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });

  it('shows fallback mode and traceable masked evidence, then records an explicit panel response', async () => {
    const api = fixtureApi(setup({ canManage: false }), run(), {
      [`POST ${reviewPath}/responses`]: () => ({ status: 200, body: { id: SOURCE_ID } }),
    });
    const user = userEvent.setup();
    renderWithProviders(<StressTestPanel selectionId={SELECTION_ID} />, { client: api.client });
    expect(await screen.findByText(en.fallbackMode)).toBeInTheDocument();
    expect(screen.queryByText(en.aiQuestion)).not.toBeInTheDocument();
    await user.click(screen.getByText(en.evidence));
    expect(screen.getByText(SOURCE_ID)).toBeVisible();
    expect(screen.getByText('03-11-2026')).toBeVisible();
    expect(screen.getByText('C-01 · measured percentile')).toBeVisible();
    expect(screen.getByText(en.approvedMinimum)).toBeVisible();
    expect(screen.getByText('Criterion: Speed')).toBeVisible();
    expect(screen.getAllByText('55.00')).toHaveLength(2);
    expect(screen.getByText('speed-v1')).toBeVisible();
    expect(screen.queryByRole('button', { name: en.editRubric })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: en.closeReview })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: en.action }), 'needs_evidence');
    await user.type(screen.getByLabelText(en.reason, { exact: false }), 'Request verified reassessment');
    await user.click(screen.getByRole('button', { name: en.respond }));
    await waitFor(() =>
      expect(api.calls.find((c) => c.path.endsWith('/responses'))?.body).toEqual({
        findingId: 'minimum:01',
        action: 'needs_evidence',
        reason: 'Request verified reassessment',
      }),
    );
  });

  it('compares a hypothetical weighting without changing the official rubric or decision', async () => {
    const review = run();
    const api = fixtureApi(setup(), review, {
      [`POST ${reviewPath}/scenarios`]: () => ({
        status: 200,
        body: {
          ...review.analysis,
          scores: [{ token: 'C-01', score: 65, evidenceIds: ['e-speed'] }],
        },
      }),
    });
    const user = userEvent.setup();
    renderWithProviders(<StressTestPanel selectionId={SELECTION_ID} />, { client: api.client });
    const speed = await screen.findByRole('spinbutton', { name: `Speed — ${en.weight}` });
    const jump = screen.getByRole('spinbutton', { name: `Jump — ${en.weight}` });
    await user.clear(speed);
    await user.type(speed, '60');
    await user.clear(jump);
    await user.type(jump, '40');
    await user.click(screen.getByRole('button', { name: en.compare }));
    const table = screen.getByRole('table', { name: en.scenario });
    expect(await within(table).findByText('65.00')).toBeInTheDocument();
    expect(within(table).getByText('67.50')).toBeInTheDocument();
    expect(within(table).getByText('-2.50')).toBeInTheDocument();
    expect(api.calls.filter((c) => c.method === 'POST').map((c) => [c.path, c.body])).toEqual([
      [`${reviewPath}/scenarios`, { weights: { speed: 0.6, jump: 0.4 } }],
    ]);
    expect(review.rubric.criteria.map((c) => c.weight)).toEqual([0.5, 0.5]);
    expect(review.candidates[0]?.decision).toBe('selected');
  });

  it('blocks responses, scenarios and closure when the saved review is stale', async () => {
    const api = fixtureApi(setup(), run({ stale: true }));
    renderWithProviders(<StressTestPanel selectionId={SELECTION_ID} />, { client: api.client });
    expect(await screen.findByRole('alert')).toHaveTextContent(en.stale);
    expect(screen.getByRole('button', { name: en.respond })).toBeDisabled();
    expect(screen.getByRole('button', { name: en.compare })).toBeDisabled();
    expect(screen.getByRole('button', { name: en.closeReview })).toBeDisabled();
    expect(screen.getByRole('button', { name: en.run })).toBeEnabled();
    expect(api.calls.filter((c) => c.method !== 'GET')).toEqual([]);
  });

  it('associates comparable scores with the correct masked candidate', async () => {
    const original = run();
    const api = fixtureApi(
      setup(),
      run({
        analysis: {
          ...original.analysis,
          findings: [
            {
              id: 'pair:01',
              kind: 'excluded_comparable',
              candidates: ['C-02', 'C-01'],
              criterionKey: null,
              evidenceIds: [],
              values: [85, 65],
            },
          ],
        },
      }),
    );
    renderWithProviders(<StressTestPanel selectionId={SELECTION_ID} />, { client: api.client });
    const excludedLabel = await screen.findByText('C-02 · score under these rules');
    const selectedLabel = screen.getByText('C-01 · score under these rules');
    expect(within(excludedLabel.parentElement!).getByText('85.00')).toBeInTheDocument();
    expect(within(selectedLabel.parentElement!).getByText('65.00')).toBeInTheDocument();
  });

  it('explains disabled access and empty findings in Hindi without overstating fairness', async () => {
    await setLanguage('hi');
    const original = run();
    const api = fixtureApi(
      setup({ enabled: false }),
      run({
        analysis: { ...original.analysis, findings: [], totalFindings: 0 },
      }),
    );
    renderWithProviders(<StressTestPanel selectionId={SELECTION_ID} />, { client: api.client });
    expect(await screen.findByText(hi.noFindings)).toBeInTheDocument();
    expect(screen.getByText(hi.disabled)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi.run })).toBeDisabled();
    expect(screen.getByRole('button', { name: hi.compare })).toBeDisabled();
  });

  it('keeps the current approved rubric and allows a fresh run after review closure', async () => {
    const settings = setup();
    settings.rubric = { ...settings.rubric!, version: 2 };
    const api = fixtureApi(
      settings,
      run({ reviewedAt: '2026-12-08T07:00:00.000Z', reviewedReason: 'Panel review recorded' }),
    );
    renderWithProviders(<StressTestPanel selectionId={SELECTION_ID} />, { client: api.client });
    await screen.findByText('Panel review recorded');
    expect(screen.getByText('Approved scoring rules · version 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: en.run })).toBeEnabled();
    expect(screen.getByRole('button', { name: en.respond })).toBeDisabled();
    expect(screen.queryByRole('button', { name: en.closeReview })).not.toBeInTheDocument();
  });
});
