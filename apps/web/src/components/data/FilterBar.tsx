import { useEffect, useId, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { Select } from '../ui/fields';
import { Button } from '../ui/Button';

export type FilterSpec =
  | { key: string; label: string; type: 'search'; placeholder?: string }
  | { key: string; label: string; type: 'select'; options: { value: string; label: string }[] };

/** Reads the current filter values from the URL. */
export function useFilters(specs: FilterSpec[]): Record<string, string> {
  const [params] = useSearchParams();
  return Object.fromEntries(specs.map((s) => [s.key, params.get(s.key) ?? '']));
}

/**
 * Filter bar whose state lives in the URL, so a filtered view can be bookmarked, shared and survives a
 * reload. Writes replace history entries (no back-button spam).
 */
export function FilterBar({ specs }: { specs: FilterSpec[] }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const active = specs.some((s) => params.get(s.key));
  const choices = specs.filter((spec) => spec.type === 'select');
  const selected = choices.filter((spec) => params.get(spec.key)).length;
  const collapseOnPhone = choices.length > 2;
  const [expanded, setExpanded] = useState(false);
  const controlsId = useId();

  const setValue = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete('page');
        next.delete('cursor');
        return next;
      },
      { replace: true },
    );

  return (
    <div role="search" className="flex flex-wrap items-end gap-3">
      {specs
        .filter((spec) => spec.type === 'search')
        .map((s) => (
          <SearchFilter
            key={s.key}
            label={s.label}
            placeholder={s.placeholder}
            value={params.get(s.key) ?? ''}
            onChange={(v) => setValue(s.key, v)}
          />
        ))}
      {collapseOnPhone && (
        <Button
          className="sm:hidden"
          variant="secondary"
          size="sm"
          aria-expanded={expanded}
          aria-controls={controlsId}
          icon={<SlidersHorizontal aria-hidden className="size-4" />}
          onClick={() => setExpanded(!expanded)}
        >
          {t('common.filters')}
          {selected > 0 && ` (${selected})`}
        </Button>
      )}
      <div
        id={controlsId}
        className={
          collapseOnPhone
            ? `${expanded ? 'grid' : 'hidden'} w-full grid-cols-2 gap-3 sm:contents`
            : 'contents'
        }
      >
        {choices.map((s) => (
          <label
            key={s.key}
            className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-muted sm:min-w-40"
          >
            {s.label}
            <Select
              aria-label={s.label}
              value={params.get(s.key) ?? ''}
              onChange={(e) => setValue(s.key, e.target.value)}
              className="h-9 text-sm"
            >
              <option value="">{t('common.all')}</option>
              {s.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </label>
        ))}
      </div>
      {active && (
        <Button
          variant="ghost"
          size="sm"
          icon={<X aria-hidden className="size-4" />}
          onClick={() =>
            setParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                specs.forEach((s) => next.delete(s.key));
                next.delete('page');
                next.delete('cursor');
                return next;
              },
              { replace: true },
            )
          }
        >
          {t('common.clearFilters')}
        </Button>
      )}
    </div>
  );
}

function SearchFilter({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (draft === value) return;
    const h = setTimeout(() => onChange(draft.trim()), 250);
    return () => clearTimeout(h);
  }, [draft, value, onChange]);
  return (
    <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-medium text-ink-muted sm:min-w-56">
      {label}
      <span className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-subtle"
        />
        <input
          type="search"
          value={draft}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          className="h-9 w-full rounded-[var(--radius-input)] border border-line-strong bg-surface ps-8 pe-3 text-sm text-ink placeholder:text-ink-subtle focus-visible:border-action"
        />
      </span>
    </label>
  );
}
