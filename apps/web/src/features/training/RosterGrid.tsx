import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { markForReason, rosterCounts, type MarkState } from '@khel/core';
import type { RosterEntry } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { cn } from '../../lib/cn';
import { pick, useLang } from '../registry/shared';
import { useCodeLabel, useCodes } from './shared';

type Marks = Record<string, MarkState>;

/**
 * Attendance for one session: one row per athlete with Present / Absent and an "other reason" sheet
 * (sick, injured, competition, leave, exams…). Athletes without consent are shown but cannot be marked.
 */
export function RosterGrid({
  roster,
  marks,
  onChange,
  readOnly,
}: {
  roster: RosterEntry[];
  marks: Marks;
  onChange: (marks: Marks) => void;
  readOnly?: boolean;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const label = useCodeLabel();
  const [reasonFor, setReasonFor] = useState<RosterEntry | null>(null);
  const counts = rosterCounts(marks, roster);
  const set = (id: string, m: MarkState | null) => {
    const next = { ...marks };
    if (m) next[id] = m;
    else delete next[id];
    onChange(next);
  };
  const markAll = () => {
    const next = { ...marks };
    for (const r of roster) if (r.canRecord && !next[r.id]) next[r.id] = { status: 'present', reason: null };
    onChange(next);
  };

  if (!roster.length) return <p className="text-ink-muted">{t('training.roster.empty')}</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted tabular" aria-live="polite">
          {t('training.roster.count', {
            present: counts.present,
            absent: counts.away,
            unmarked: counts.unmarked,
          })}
        </p>
        {!readOnly && (
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={markAll} disabled={counts.unmarked === 0}>
              {t('training.roster.allPresent')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => onChange({})}
              disabled={!Object.keys(marks).length}
            >
              {t('training.roster.clear')}
            </Button>
          </div>
        )}
      </div>
      <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line">
        {roster.map((r) => {
          const m = marks[r.id];
          const name = pick(lang, r.nameEn, r.nameHi);
          const other = m && m.status !== 'present' && m.status !== 'absent';
          return (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{name}</p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                  <span className="tabular">{r.humanId}</span>
                  {r.onLeave && <Badge>{t('training.roster.onLeave')}</Badge>}
                  {!r.canRecord && <Badge>{t('training.roster.noConsent')}</Badge>}
                  {other && (
                    <span className="font-medium text-ink">
                      {t(`training.status.${m.status}`)}
                      {m.reason && ` · ${label('absence_reason', m.reason)}`}
                    </span>
                  )}
                </p>
              </div>
              {r.canRecord && (
                <div role="group" aria-label={name} className="flex gap-1">
                  <Toggle
                    pressed={m?.status === 'present'}
                    disabled={readOnly}
                    label={t('training.status.present')}
                    onClick={() =>
                      set(r.id, m?.status === 'present' ? null : { status: 'present', reason: null })
                    }
                  >
                    {t('training.roster.presentShort')}
                  </Toggle>
                  <Toggle
                    pressed={m?.status === 'absent'}
                    disabled={readOnly}
                    label={t('training.status.absent')}
                    onClick={() =>
                      set(r.id, m?.status === 'absent' ? null : { status: 'absent', reason: null })
                    }
                  >
                    {t('training.roster.absentShort')}
                  </Toggle>
                  <Toggle
                    pressed={Boolean(other)}
                    disabled={readOnly}
                    label={t('training.roster.more')}
                    onClick={() => setReasonFor(r)}
                  >
                    …
                  </Toggle>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {reasonFor && (
        <ReasonSheet
          name={pick(lang, reasonFor.nameEn, reasonFor.nameHi)}
          current={marks[reasonFor.id]}
          onPick={(m) => {
            set(reasonFor.id, m);
            setReasonFor(null);
          }}
          onClose={() => setReasonFor(null)}
        />
      )}
    </div>
  );
}

function Toggle({
  pressed,
  disabled,
  label,
  onClick,
  children,
}: {
  pressed: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'h-10 min-w-11 rounded-[var(--radius-input)] border px-3 text-sm font-semibold',
        pressed
          ? 'border-transparent bg-action text-action-ink'
          : 'border-line-strong bg-surface hover:bg-sunken',
        'disabled:opacity-60',
      )}
    >
      {children}
    </button>
  );
}

/** The reasons an athlete missed training, from the admin-editable absence reason list. */
function ReasonSheet({
  name,
  current,
  onPick,
  onClose,
}: {
  name: string;
  current: MarkState | undefined;
  onPick: (m: MarkState) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const reasons = useCodes('absence_reason');
  const chosen = (code: string) => {
    const m = markForReason(code);
    return current?.status === m.status && (current.reason ?? null) === m.reason;
  };
  return (
    <Dialog
      open
      size="sm"
      onOpenChange={(o) => !o && onClose()}
      title={t('training.roster.reasonFor', { name })}
    >
      <ul className="flex flex-col gap-1">
        {reasons.map((r) => (
          <li key={r.code}>
            <button
              type="button"
              aria-pressed={chosen(r.code)}
              onClick={() => onPick(markForReason(r.code))}
              className={cn(
                'flex h-11 w-full items-center rounded-[var(--radius-input)] border px-3 text-start text-sm',
                chosen(r.code) ? 'border-action bg-action-soft font-medium' : 'border-line hover:bg-sunken',
              )}
            >
              {pick(lang, r.labelEn, r.labelHi)}
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
