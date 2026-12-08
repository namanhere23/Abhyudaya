import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PROGRESS_STATUSES } from '@khel/core';
import { i18n } from '../../lib/i18n';
import { renderWithProviders } from '../../test/render';
import { StatusChip } from './StatusChip';
import { useToast } from './Toast';
import { PercentileBar } from '../data/PercentileBar';
import { useState } from 'react';
import { Dialog } from './overlays';
import { Field, Input } from './fields';

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

it('links an invalid field to its visible error', () => {
  renderWithProviders(
    <Field label="Name" hint="Enter the name." error="A name is required.">
      {({ id, describedBy, invalid }) => (
        <Input id={id} aria-describedby={describedBy} aria-invalid={invalid} />
      )}
    </Field>,
  );
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveAttribute(
    'aria-describedby',
    screen.getByRole('alert').id,
  );
});

describe('StatusChip', () => {
  it('renders an icon and a translated label for every status', () => {
    renderWithProviders(
      <div>
        {PROGRESS_STATUSES.map((s) => (
          <StatusChip key={s} status={s} />
        ))}
      </div>,
    );
    for (const s of PROGRESS_STATUSES) {
      const chip = document.querySelector(`[data-status="${s}"]`)!;
      expect(chip.querySelector('svg')).not.toBeNull();
      expect(chip.textContent).toBe(i18n.t(`status.${s}`));
    }
    expect(screen.getByText('Stalled')).toBeInTheDocument();
  });

  it('switches the label to Hindi', async () => {
    await i18n.changeLanguage('hi');
    renderWithProviders(<StatusChip status="on_track" />);
    expect(
      screen.getByText(i18n.getResource('hi', 'translation', 'status.on_track') as string),
    ).toBeInTheDocument();
  });
});

describe('PercentileBar', () => {
  it('places the marker at the percentile and exposes an accessible meter', () => {
    renderWithProviders(<PercentileBar label="Speed" percentile={82.4} valueText="6.82 s" />);
    const meter = screen.getByRole('meter', { name: 'Speed' });
    expect(meter).toHaveAttribute('aria-valuenow', '82');
    expect(meter.getAttribute('aria-valuetext')).toContain('6.82 s');
    expect(meter.getAttribute('aria-valuetext')).toContain('82th percentile');
    expect(screen.getByTestId('percentile-marker').style.left).toBe('82%');
  });

  it('clamps out-of-range values', () => {
    renderWithProviders(<PercentileBar label="Power" percentile={140} />);
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '100');
  });
});

describe('Toast', () => {
  function Trigger({ onUndo }: { onUndo: () => void }) {
    const toast = useToast();
    return <button onClick={() => toast({ message: 'Attendance saved', onUndo })}>go</button>;
  }

  it('calls the undo callback and closes', async () => {
    const onUndo = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(<Trigger onUndo={onUndo} />);
    await user.click(screen.getByText('go'));
    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent('Attendance saved');
    await user.click(within(toast).getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledOnce();
    expect(screen.queryByText('Attendance saved')).not.toBeInTheDocument();
  });

  it('closes by itself after its duration', async () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(<Trigger onUndo={() => undefined} />);
      act(() => screen.getByText('go').click());
      expect(screen.getByText('Attendance saved')).toBeInTheDocument();
      act(() => vi.advanceTimersByTime(8100));
      expect(screen.queryByText('Attendance saved')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Dialog', () => {
  function Opener() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open details
        </button>
        <Dialog open={open} onOpenChange={setOpen} title="Details">
          <button type="button">Inside</button>
        </Dialog>
      </>
    );
  }

  it('keeps focus inside while open and gives it back to the opener on Escape', async () => {
    renderWithProviders(<Opener />);
    const user = userEvent.setup();
    const opener = screen.getByRole('button', { name: 'Open details' });
    opener.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Details' });
    await user.tab();
    await user.tab();
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});
