import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useNavigate } from 'react-router';
import { renderWithProviders } from '../test/render';
import { dateParam, enumParam, textParam, useUrlState } from './url-state';

const fields = {
  state: enumParam(['', 'open', 'closed'] as const, 'open'),
  action: textParam(/^[\w.]*$/),
  from: dateParam,
};
function Probe() {
  const { values, setValues, search } = useUrlState(fields);
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="state">{JSON.stringify(values)}</output>
      <output data-testid="search">{search}</output>
      <button onClick={() => setValues({ state: 'closed' })}>Closed</button>
      <button onClick={() => setValues({ state: '' })}>All</button>
      <button onClick={() => navigate(-1)}>Back</button>
    </>
  );
}

describe('validated URL work context', () => {
  it('rejects invalid enums, dates and unapproved free text before API queries', () => {
    renderWithProviders(<Probe />, { path: '/queue?state=evil&from=2026-02-30&action=someone%40example.in' });
    expect(JSON.parse(screen.getByTestId('state').textContent!)).toEqual({
      state: 'open',
      from: '',
      action: '',
    });
  });

  it('retains unrelated context, resets pagination, and restores filters on Back', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Probe />, { path: '/queue?tab=history&page=4&cursor=old&state=open' });
    await user.click(screen.getByRole('button', { name: 'Closed' }));
    expect(screen.getByTestId('search')).toHaveTextContent('?tab=history&state=closed');
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(JSON.parse(screen.getByTestId('state').textContent!).state).toBe('open');
    expect(screen.getByTestId('search')).toHaveTextContent('page=4');
  });

  it('keeps an explicit all selection distinct from the default open filter', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Probe />);
    await user.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByTestId('search')).toHaveTextContent('?state=');
    expect(JSON.parse(screen.getByTestId('state').textContent!).state).toBe('');
  });
});
