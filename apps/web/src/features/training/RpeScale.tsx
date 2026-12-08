import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn';
import { useLang } from '../registry/shared';
import { anchorFor } from './shared';

const VALUES = Array.from({ length: 11 }, (_, i) => i);
const STEP: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };

/**
 * Session effort 0–10 as one row of choices. Anchor words (from config, in the reader's language) sit
 * under the values they name, so a coach picks "Hard / कठिन" rather than a bare number.
 */
export function RpeScale({
  value,
  onChange,
  anchors,
  disabled,
  label,
}: {
  value: number | null;
  onChange: (v: number) => void;
  anchors: readonly (readonly [number, string, string])[];
  disabled?: boolean;
  label: string;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const move = (group: HTMLElement, delta: number) => {
    onChange(Math.max(0, Math.min(10, (value ?? 0) + delta)));
    // Roving focus: keep the keyboard on the chosen value.
    requestAnimationFrame(() => group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
  };
  return (
    <div>
      <p id="rpe-label" className="text-sm font-medium">
        {label}
      </p>
      <p className="text-xs text-ink-muted">{t('training.sessions.rpeHint')}</p>
      <div
        role="radiogroup"
        aria-labelledby="rpe-label"
        className="mt-2 grid grid-cols-11 gap-1"
        onKeyDown={(e) => {
          const delta = STEP[e.key];
          if (delta === undefined || disabled) return;
          e.preventDefault();
          move(e.currentTarget, delta);
        }}
      >
        {VALUES.map((v) => {
          const anchor = anchors.find((a) => a[0] === v);
          const selected = v === value;
          return (
            <div key={v} className="flex flex-col items-center gap-1">
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={t('training.rpe.value', { value: v, label: anchorFor(anchors, v, lang) })}
                tabIndex={selected || (value === null && v === 0) ? 0 : -1}
                disabled={disabled}
                onClick={() => onChange(v)}
                className={cn(
                  'h-10 w-full rounded-[var(--radius-input)] border text-sm font-semibold tabular',
                  selected
                    ? 'border-transparent bg-action text-action-ink'
                    : 'border-line-strong bg-surface hover:bg-sunken',
                  'disabled:opacity-60',
                )}
              >
                {v}
              </button>
              <span aria-hidden className="min-h-8 text-center text-[11px] leading-tight text-ink-muted">
                {anchor ? (lang === 'hi' ? anchor[2] : anchor[1]) : ''}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
