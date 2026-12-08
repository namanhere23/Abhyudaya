import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DqIssue } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const ISSUE = '0190a000-0000-7000-8000-00000000e001';
const ATH = '0190a000-0000-7000-8000-00000000e0a1';

const issue: DqIssue = {
  id: ISSUE,
  kind: 'implausible_improvement',
  severity: 'high',
  status: 'open',
  institutionId: 'i1',
  institutionName: 'Kanpur Stadium',
  districtName: 'Kanpur Nagar',
  subjectType: 'result',
  subjectId: 'r1',
  athleteId: ATH,
  athleteName: 'Asha Verma',
  details: { testCode: 'SPRINT_30M', previous: 5.4, value: 4.6, days: 12, typicalErrors: 6.2 },
  resolution: null,
  resolutionNote: null,
  resolvedAt: null,
  updatedAt: '2026-12-01T04:00:00Z',
};

const setup = () => {
  const seen: URL[] = [];
  const acted: unknown[] = [];
  const api = fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({
        status: 200,
        body: meFor('district_officer', { 'dq.workbench': 'district', 'results.verify': 'district' }),
      }),
      'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
      'GET /data-quality/issues': (_b, url) => {
        seen.push(url);
        const kind = url.searchParams.get('kind');
        const items = kind && kind !== issue.kind ? [] : [issue];
        return { status: 200, body: { items, counts: [], total: items.length } };
      },
      [`POST /data-quality/issues/${ISSUE}/action`]: (b) => {
        acted.push(b);
        return {
          status: 200,
          body: { id: ISSUE, status: 'open', resolution: 'retest_requested', notified: 1 },
        };
      },
      'GET /data-quality/scores': () => ({
        status: 200,
        body: {
          mean: 84.5,
          institutions: [
            {
              institutionId: 'i1',
              name: 'Kanpur Stadium',
              districtName: 'Kanpur Nagar',
              score: 72,
              periodEnd: '2026-11-30',
              components: {},
              history: [
                { periodEnd: '2026-10-31', score: 80 },
                { periodEnd: '2026-11-30', score: 72 },
              ],
            },
          ],
        },
      }),
    },
    { signedIn: true },
  );
  return { ...api, seen, acted };
};

describe('data-quality workbench (P17)', () => {
  it('restores a bookmarked filter and tab without dropping the queue context', async () => {
    const { client, seen } = setup();
    const { router } = renderApp(client, '/data-quality?tab=scores&severity=high&status=resolved');
    expect(await screen.findByRole('table', { name: 'Institution Data Quality Scores' })).toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: 'Issues' }));
    await screen.findByRole('region', { name: /Implausible improvement/ });
    expect(seen.at(-1)?.searchParams.get('status')).toBe('resolved');
    expect(seen.at(-1)?.searchParams.get('severity')).toBe('high');
    expect(router.state.location.search).toContain('severity=high');
    expect(router.state.location.search).toContain('status=resolved');
  });

  it('lists open issues with their evidence and filters by check', async () => {
    const { client, seen } = setup();
    renderApp(client, '/data-quality');
    const card = await screen.findByRole('region', { name: /Implausible improvement: Kanpur Stadium/ });
    expect(within(card).getByText('SPRINT_30M')).toBeInTheDocument();
    expect(within(card).getByText('6.2')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Asha Verma' })).toHaveAttribute(
      'href',
      `/athletes/${ATH}`,
    );
    expect(seen[0]!.searchParams.get('status')).toBe('open');
    await userEvent.selectOptions(screen.getByLabelText('Check'), 'identical_values');
    expect(await screen.findByText('No issues match these filters.')).toBeInTheDocument();
    expect(seen.at(-1)!.searchParams.get('kind')).toBe('identical_values');
  });

  it('records an action only with a note', async () => {
    const { client, acted } = setup();
    renderApp(client, '/data-quality');
    await userEvent.click(await screen.findByRole('button', { name: 'Act on issue' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('radio', { name: /Request retest/ }));
    const record = within(dialog).getByRole('button', { name: 'Record' });
    expect(record).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/Note/), 'Timing gate misaligned');
    expect(record).toBeEnabled();
    await userEvent.click(record);
    await waitFor(() =>
      expect(acted).toEqual([{ action: 'retest_requested', note: 'Timing gate misaligned' }]),
    );
  });

  it('shows institution scores with their history and links to the verification queues', async () => {
    const { client } = setup();
    renderApp(client, '/data-quality');
    await userEvent.click(await screen.findByRole('tab', { name: 'Scores' }));
    const table = await screen.findByRole('table', { name: 'Institution Data Quality Scores' });
    expect(within(table).getByText('80 → 72')).toBeInTheDocument();
    expect(screen.getByText('Mean score: 84.5')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Verification' }));
    const links = await screen.findAllByRole('link', { name: 'Open queue' });
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '/assessments/verification',
      '/competitions/verification',
    ]);
  });
});
