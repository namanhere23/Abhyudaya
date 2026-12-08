import { afterEach, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { renderWithProviders } from '../../test/render';
import { CalendarDate } from './CalendarDate';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('shows the new local calendar day after midnight in India while UTC is still on the previous day', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-08T18:31:00Z'));
  const { container } = renderWithProviders(<CalendarDate />);
  const date = container.querySelector('time');
  expect(date).toHaveAttribute('datetime', '2026-12-09');
  expect(date).toHaveTextContent('09-12-2026');
});
