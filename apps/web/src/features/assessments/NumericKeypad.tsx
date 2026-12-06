import { useTranslation } from 'react-i18next';
import { Delete } from 'lucide-react';
import { cn } from '../../lib/cn';

/** Applies one key press to a typed value, keeping it a valid number with at most `decimals` places. */
export function pressKey(value: string, key: string, decimals: number): string {
  if (key === 'clear') return '';
  if (key === 'back') return value.slice(0, -1);
  if (key === '.') {
    if (decimals === 0 || value.includes('.')) return value;
    return value === '' ? '0.' : `${value}.`;
  }
  if (!/^\d$/.test(key)) return value;
  const dot = value.indexOf('.');
  if (dot >= 0 && value.length - dot - 1 >= decimals) return value;
  if (value === '0') return key; // no leading zeros
  if (value.replace('.', '').length >= 7) return value;
  return value + key;
}

const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'back'] as const;

/**
 * A large on-screen number pad for the station (FR-ASM-02): one hand on the tape or stopwatch, the other
 * typing, often in sunlight on a phone. Physical keyboards still type into the attempt field.
 */
export function NumericKeypad({
  value,
  onChange,
  decimals,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  decimals: number;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('assessment.station.keypad')} className="grid grid-cols-3 gap-2">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          disabled={disabled || (k === '.' && decimals === 0)}
          onClick={() => onChange(pressKey(value, k, decimals))}
          aria-label={k === 'back' ? t('assessment.station.backspace') : undefined}
          className={cn(
            'flex h-14 items-center justify-center rounded-[var(--radius-input)] border border-line-strong bg-surface text-xl font-semibold tabular',
            'hover:bg-sunken active:bg-sunken disabled:opacity-40',
          )}
        >
          {k === 'back' ? <Delete aria-hidden className="size-5" /> : k}
        </button>
      ))}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange('')}
        className="col-span-3 h-10 rounded-[var(--radius-input)] text-sm text-ink-muted hover:bg-sunken"
      >
        {t('assessment.station.clear')}
      </button>
    </div>
  );
}
