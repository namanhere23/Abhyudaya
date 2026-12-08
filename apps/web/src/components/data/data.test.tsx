import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { i18n } from '../../lib/i18n';
import { renderWithProviders } from '../../test/render';
import { DataTable } from './DataTable';
import { FilterBar, useFilters, type FilterSpec } from './FilterBar';

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

interface Row {
  name: string;
  district: string;
  score: number;
}
const rows: Row[] = [
  { name: 'Bina', district: 'Lucknow', score: 61 },
  { name: 'Arun', district: 'Varanasi', score: 74 },
  { name: 'Chitra', district: 'Lucknow', score: 55 },
];
const columns: ColumnDef<Row, unknown>[] = [
  { accessorKey: 'name', header: 'Name', meta: { filterable: true }, enableHiding: false },
  { accessorKey: 'district', header: 'District', meta: { filterable: true } },
  { accessorKey: 'score', header: 'Score', meta: { numeric: true } },
];
const firstColumn = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0]!.textContent);

describe('DataTable', () => {
  it('states that sorting a partial cursor-loaded collection is local to loaded rows', () => {
    renderWithProviders(<DataTable data={rows} columns={columns} caption="Athletes" totalCount={82} />);
    expect(screen.getByText(/Showing 3 of 82 matches/)).toHaveTextContent('loaded rows only');
    expect(screen.getByRole('table')).toHaveAccessibleDescription(/Showing 3 of 82 matches/);
  });

  it('reports server sort changes without sorting only the current page', async () => {
    const user = userEvent.setup();
    const changed = vi.fn();
    renderWithProviders(
      <DataTable
        data={rows}
        columns={columns}
        caption="Athletes"
        sortingMode="server"
        sorting={[]}
        onSortingChange={changed}
        totalCount={82}
      />,
    );
    await user.click(screen.getByRole('button', { name: /^Name/ }));
    expect(changed).toHaveBeenCalledWith([{ id: 'name', desc: false }]);
    expect(firstColumn()).toEqual(['Bina', 'Arun', 'Chitra']);
  });

  it('does not open a row when a nested action is clicked or activated from the keyboard', async () => {
    const user = userEvent.setup();
    const opened = vi.fn();
    const action = vi.fn();
    renderWithProviders(
      <DataTable
        data={rows}
        columns={[
          ...columns,
          {
            id: 'action',
            header: 'Actions',
            cell: () => <button onClick={action}>Review</button>,
          },
        ]}
        caption="Athletes"
        onRowClick={opened}
      />,
    );
    const button = screen.getAllByRole('button', { name: 'Review' })[0]!;
    await user.click(button);
    await user.keyboard('{Enter}');
    expect(action).toHaveBeenCalledTimes(2);
    expect(opened).not.toHaveBeenCalled();
  });
  it('sorts by a column and reports it with aria-sort', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DataTable data={rows} columns={columns} caption="Athletes" />);
    expect(firstColumn()).toEqual(['Bina', 'Arun', 'Chitra']);
    await user.click(screen.getByRole('button', { name: /^Score/ }));
    expect(screen.getByRole('columnheader', { name: /Score/ })).toHaveAttribute('aria-sort');
    const asc = firstColumn();
    await user.click(screen.getByRole('button', { name: /^Score/ }));
    const desc = firstColumn();
    expect(desc).toEqual([...asc].reverse());
    expect(new Set(asc)).toEqual(new Set(['Bina', 'Arun', 'Chitra']));
  });

  it('filters a column and shows the row count', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DataTable data={rows} columns={columns} caption="Athletes" />);
    expect(screen.getByText('3 rows')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Filter District' }), 'Luck');
    expect(firstColumn()).toEqual(['Bina', 'Chitra']);
    expect(screen.getByText('2 rows')).toBeInTheDocument();
    await user.clear(screen.getByRole('searchbox', { name: 'Filter District' }));
    await user.type(screen.getByRole('searchbox', { name: 'Filter Name' }), 'zzz');
    expect(screen.getByText('No results match these filters.')).toBeInTheDocument();
  });

  it('hides and restores a column with the column chooser', async () => {
    const user = userEvent.setup();
    renderWithProviders(<DataTable data={rows} columns={columns} caption="Athletes" />);
    expect(screen.getByRole('columnheader', { name: /District/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Columns' }));
    const group = await screen.findByRole('group', { name: 'Columns' });
    expect(within(group).queryByLabelText('Name')).toBeNull(); // not hideable
    await user.click(within(group).getByRole('checkbox', { name: 'District' }));
    expect(screen.queryByRole('columnheader', { name: /District/ })).toBeNull();
    await user.click(within(group).getByRole('checkbox', { name: 'District' }));
    expect(screen.getByRole('columnheader', { name: /District/ })).toBeInTheDocument();
  });

  it('opens a row with Enter as well as a click', async () => {
    const user = userEvent.setup();
    const opened: string[] = [];
    renderWithProviders(
      <DataTable data={rows} columns={columns} caption="Athletes" onRowClick={(r) => opened.push(r.name)} />,
    );
    await user.click(screen.getByText('Arun'));
    screen.getAllByRole('row')[1]!.focus();
    await user.keyboard('{Enter}');
    expect(opened).toEqual(['Arun', 'Bina']);
  });
});

describe('FilterBar', () => {
  const specs: FilterSpec[] = [
    { key: 'q', label: 'Search', type: 'search' },
    {
      key: 'sport',
      label: 'Sport',
      type: 'select',
      options: [
        { value: 'athletics', label: 'Athletics' },
        { value: 'wrestling', label: 'Wrestling' },
      ],
    },
  ];
  function Probe() {
    const loc = useLocation();
    const f = useFilters(specs);
    return (
      <>
        <FilterBar specs={specs} />
        <output data-testid="url">{loc.search}</output>
        <output data-testid="values">{JSON.stringify(f)}</output>
      </>
    );
  }

  it('writes filter values to the URL and clears them', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/athletes" element={<Probe />} />
      </Routes>,
      { path: '/athletes?page=3' },
    );
    await user.selectOptions(screen.getByLabelText('Sport'), 'wrestling');
    expect(screen.getByTestId('url').textContent).toBe('?sport=wrestling');
    await user.type(screen.getByRole('searchbox', { name: 'Search' }), 'asha');
    await waitFor(() => expect(screen.getByTestId('url').textContent).toContain('q=asha'));
    expect(JSON.parse(screen.getByTestId('values').textContent!)).toEqual({ q: 'asha', sport: 'wrestling' });
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByTestId('url').textContent).toBe('');
  });

  it('reads initial values from the URL', () => {
    renderWithProviders(
      <Routes>
        <Route path="/athletes" element={<Probe />} />
      </Routes>,
      { path: '/athletes?sport=athletics' },
    );
    expect(screen.getByLabelText('Sport')).toHaveValue('athletics');
  });

  it('keeps the search field available and counts selected choices in the phone filter disclosure', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <FilterBar
        specs={[
          ...specs,
          { key: 'district', label: 'District', type: 'select', options: [] },
          { key: 'consent', label: 'Consent', type: 'select', options: [] },
        ]}
      />,
      { path: '/athletes?sport=athletics' },
    );
    const toggle = screen.getByRole('button', { name: 'Filters (1)' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('searchbox', { name: 'Search' })).toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.selectOptions(screen.getByLabelText('Sport'), '');
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
  });

  it('clears dependent pagination while retaining unrelated tab context', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Probe />, { path: '/athletes?tab=history&page=3&cursor=next&sport=athletics' });
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByTestId('url')).toHaveTextContent('?tab=history');
    expect(screen.getByTestId('url').textContent).not.toContain('page=');
    expect(screen.getByTestId('url').textContent).not.toContain('cursor=');
  });
});
