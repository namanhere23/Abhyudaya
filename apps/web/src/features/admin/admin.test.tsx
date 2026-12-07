import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MasterTable } from '@khel/api-client';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';
import { toValues } from './MasterDataPage';

beforeAll(async () => {
  await import('./index');
}, 60_000);

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const mappings: MasterTable = {
  key: 'metric_test_mappings',
  readOnly: true,
  effectiveDated: false,
  fields: [],
  refs: {},
  rows: [
    { id: 'm1', metricCode: 'SPEED', sportCode: null, testCode: 'SPRINT_30M', weight: 0.6, validTo: null },
    { id: 'm2', metricCode: 'SPEED', sportCode: null, testCode: 'FLYING_20M', weight: 0.4, validTo: null },
    {
      id: 'm0',
      metricCode: 'SPEED',
      sportCode: null,
      testCode: 'OLD_TEST',
      weight: 1,
      validTo: '2026-01-01',
    },
  ],
};

const sports: MasterTable = {
  key: 'sports',
  readOnly: false,
  effectiveDated: false,
  fields: [
    { name: 'code', type: 'text', required: true, nullable: false, editable: true, immutable: true },
    { name: 'nameEn', type: 'text', required: true, nullable: false, editable: true, immutable: false },
    { name: 'scoring', type: 'json', required: false, nullable: true, editable: true, immutable: false },
  ],
  refs: {},
  rows: [{ id: 's1', code: 'ATH', nameEn: 'Athletics', scoring: { kind: 'time' } }],
};

const setup = () => {
  const sent: { method: string; body: unknown }[] = [];
  const api = fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 't', demo: false } }),
      'GET /me': () => ({ status: 200, body: meFor('mis_admin', { 'config.manage': 'edit' }) }),
      'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
      'GET /admin/master': () => ({
        status: 200,
        body: [
          { key: 'sports', rows: 1, readOnly: false, effectiveDated: false },
          { key: 'metric_test_mappings', rows: 3, readOnly: true, effectiveDated: false },
        ],
      }),
      'GET /admin/master/sports': () => ({ status: 200, body: sports }),
      'GET /admin/master/metric_test_mappings': () => ({ status: 200, body: mappings }),
      'PUT /admin/master/metric-weights': (b) => {
        sent.push({ method: 'PUT', body: b });
        return { status: 200, body: { before: [], after: [], validFrom: '2026-12-07' } };
      },
      'PATCH /admin/master/sports/s1': (b) => {
        sent.push({ method: 'PATCH', body: b });
        return { status: 200, body: {} };
      },
    },
    { signedIn: true },
  );
  return { ...api, sent };
};

describe('master data editors (P19)', () => {
  it('blocks a weight set that does not add up to 1 and saves one that does', async () => {
    const { client, sent } = setup();
    renderApp(client, '/admin/master-data');
    await screen.findByRole('option', { name: /Metric weights/ });
    await userEvent.selectOptions(screen.getByLabelText('Master data'), 'metric_test_mappings');
    const weight = await screen.findByLabelText('Weight SPRINT_30M');
    expect(screen.queryByDisplayValue('OLD_TEST')).not.toBeInTheDocument();
    expect(screen.getByText('Total 1')).toBeInTheDocument();

    await userEvent.clear(weight);
    await userEvent.type(weight, '0.5');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The weights add up to 0.9; they must add up to 1.',
    );
    await userEvent.type(screen.getByLabelText(/Reason for the change/), 'Flying sprint is more reliable');
    const save = screen.getByRole('button', { name: 'Save weights from today' });
    expect(save).toBeDisabled();

    await userEvent.clear(screen.getByLabelText('Weight FLYING_20M'));
    await userEvent.type(screen.getByLabelText('Weight FLYING_20M'), '0.5');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(save).toBeEnabled();
    await userEvent.click(save);
    await waitFor(() =>
      expect(sent).toEqual([
        {
          method: 'PUT',
          body: {
            metricCode: 'SPEED',
            sportCode: null,
            weights: [
              { testCode: 'SPRINT_30M', weight: 0.5 },
              { testCode: 'FLYING_20M', weight: 0.5 },
            ],
            reason: 'Flying sprint is more reliable',
          },
        },
      ]),
    );
  });

  it('edits a row without its permanent code and refuses JSON that does not parse', async () => {
    const { client, sent } = setup();
    renderApp(client, '/admin/master-data');
    await userEvent.click(await screen.findByText('Athletics'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText(/^code/)).not.toBeInTheDocument();
    const scoring = within(dialog).getByLabelText(/scoring/);
    await userEvent.clear(scoring);
    await userEvent.type(scoring, 'not json');
    await userEvent.type(within(dialog).getByLabelText(/Reason for the change/), 'Rename the sport');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Not valid JSON.')).toBeInTheDocument();
    expect(sent).toEqual([]);

    await userEvent.clear(scoring);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(sent).toEqual([
        {
          method: 'PATCH',
          body: { values: { nameEn: 'Athletics', scoring: null }, reason: 'Rename the sport' },
        },
      ]),
    );
  });

  it('turns form text into typed values', () => {
    const fields = [
      { name: 'n', type: 'int', required: true, nullable: false, editable: true, immutable: false },
      { name: 'x', type: 'number', required: false, nullable: true, editable: true, immutable: false },
      { name: 'b', type: 'bool', required: false, nullable: false, editable: true, immutable: false },
      { name: 'd', type: 'text', required: false, nullable: false, editable: true, immutable: false },
    ] as const;
    expect(toValues([...fields], { n: '3', x: '', b: true, d: '' })).toEqual({
      values: { n: 3, x: null, b: true },
      bad: [],
    });
    expect(toValues([...fields], { n: '3.5', x: 'abc', b: false, d: 'z' }).bad).toEqual(['n', 'x']);
  });
});
