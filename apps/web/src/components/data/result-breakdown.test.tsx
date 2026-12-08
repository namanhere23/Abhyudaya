import { expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '../../test/render';
import { ResultBreakdown } from './ResultBreakdown';

it('summarises only supplied records and accounts for every category in the legend', () => {
  renderWithProviders(
    <ResultBreakdown title="Cases by stage" labels={['A', 'B', 'A', 'C', 'D', 'E', 'B', 'A']} />,
  );
  const figure = screen.getByRole('figure');
  expect(figure.querySelector('figcaption')).toHaveTextContent('8');
  expect(within(figure).getByText('From the records loaded')).toBeVisible();
  expect(
    within(figure)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['A · 3', 'B · 2', 'C · 1', 'Other · 2']);
});

it('leaves empty and loading screens to the page that owns the data', () => {
  renderWithProviders(
    <>
      <ResultBreakdown title="Cases" />
      <ResultBreakdown title="Cases" labels={[]} />
    </>,
  );
  expect(screen.queryByRole('figure')).not.toBeInTheDocument();
});
