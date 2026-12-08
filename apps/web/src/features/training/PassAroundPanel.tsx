import { useTranslation } from 'react-i18next';
import type { RosterEntry } from '@khel/api-client';
import type { MarkState } from '@khel/core';
import { Switch } from '../../components/ui/fields';
import { SelectField } from '../registry/form';
import { pick, useLang } from '../registry/shared';
import { anchorFor } from './shared';

const VALUES = Array.from({ length: 11 }, (_, i) => i);

/**
 * "Pass-around" mode (FR-TRN-03): the phone or tablet goes round the squad and each athlete present gives
 * their own effort. An athlete left on "Squad" follows the squad effort.
 */
export function PassAroundPanel({
  on,
  onToggle,
  roster,
  marks,
  efforts,
  squadRpe,
  anchors,
  onChange,
  disabled,
}: {
  on: boolean;
  onToggle: (on: boolean) => void;
  roster: RosterEntry[];
  marks: Record<string, MarkState>;
  efforts: Record<string, number | null>;
  squadRpe: number;
  anchors: readonly (readonly [number, string, string])[];
  onChange: (efforts: Record<string, number | null>) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const present = roster.filter((r) => marks[r.id]?.status === 'present');
  const label = (v: number) => {
    const word = anchorFor(anchors, v, lang);
    return word ? `${v} · ${word}` : String(v);
  };
  return (
    <div className="flex flex-col gap-3">
      {!disabled && (
        <Switch checked={on} onCheckedChange={onToggle} label={t('training.passAround.toggle')} />
      )}
      {on && (
        <>
          <p className="text-xs text-ink-muted">{t('training.passAround.hint')}</p>
          {present.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('training.passAround.nobody')}</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {present.map((r) => (
                <li key={r.id}>
                  {disabled ? (
                    <p className="text-sm">
                      {pick(lang, r.nameEn, r.nameHi)}:{' '}
                      <span className="tabular">{label(efforts[r.id] ?? squadRpe)}</span>
                    </p>
                  ) : (
                    <SelectField
                      label={pick(lang, r.nameEn, r.nameHi)}
                      value={
                        efforts[r.id] === null || efforts[r.id] === undefined ? '' : String(efforts[r.id])
                      }
                      placeholder={t('training.passAround.squad', { value: squadRpe })}
                      onChange={(v) => onChange({ ...efforts, [r.id]: v === '' ? null : Number(v) })}
                      options={VALUES.map((v) => ({ value: String(v), label: label(v) }))}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
