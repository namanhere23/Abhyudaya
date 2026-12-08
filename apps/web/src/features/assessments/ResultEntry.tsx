import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  addDays,
  daysBetween,
  resultFeedback,
  scoreAttempts,
  uuidv7,
  type MeasurementMethod,
} from '@khel/core';
import type { ResultStatus, StationAthlete, StationView, TestDefinition } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { cn } from '../../lib/cn';
import { SelectField, TextField } from '../registry/form';
import { todayIso } from '../registry/shared';
import { Input } from '../../components/ui/fields';
import { NumericKeypad } from './NumericKeypad';
import { Stopwatch } from './Stopwatch';
import { ValidationStrip } from './ValidationStrip';
import { fmtValue } from './shared';

const STATUSES: ResultStatus[] = ['valid', 'absent', 'injured', 'invalid'];

export interface ResultDraft {
  measuredOn: string;
  id: string;
  athleteId: string;
  testVersionId: string;
  attempts: number[];
  method: MeasurementMethod;
  status: ResultStatus;
  statusReason: string | null;
  supersedesId: string | null;
  confirmedOutlier: boolean;
}

/**
 * One athlete's entry for one test: attempts through the number pad (or the stopwatch for timed tests),
 * the counted value by the test's scoring rule, and instant feedback from the core rules before saving.
 * A saved result is corrected by a new result that supersedes it (append-only).
 */
export function ResultEntry({
  station,
  test,
  athlete,
  onSave,
  saving,
}: {
  station: StationView;
  test: TestDefinition;
  athlete: StationAthlete;
  onSave: (draft: ResultDraft) => void;
  saving: boolean;
}) {
  const { t } = useTranslation();
  const saved = athlete.results[test.testCode];
  const today = todayIso();
  const day = station.event.heldOn ?? (station.event.scheduledOn < today ? station.event.scheduledOn : today);
  const [measuredOn, setMeasuredOn] = useState(saved?.measuredOn ?? day);
  const maximumOffset = Math.min(station.retestWindowDays ?? 0, Math.max(0, daysBetween(day, today)));
  const lastDay = addDays(day, maximumOffset).toISOString().slice(0, 10);
  const defaultMethod =
    station.event.timingMethod && test.methods.includes(station.event.timingMethod)
      ? station.event.timingMethod
      : (test.methods[0] ?? 'manual');
  const [method, setMethod] = useState<MeasurementMethod>(saved?.method ?? defaultMethod);
  const [status, setStatus] = useState<ResultStatus>('valid');
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState<string[]>(() => Array.from({ length: test.attempts }, () => ''));
  const [active, setActive] = useState(0);
  const [confirmed, setConfirmed] = useState(false);

  const attempts = typed.map((v) => Number(v)).filter((v, i) => typed[i] !== '' && Number.isFinite(v));
  const value = scoreAttempts(attempts, test.scoringRule, test.direction, test.decimals);
  const previous = athlete.previous[test.testCode] ?? null;
  const feedback = useMemo(
    () =>
      value === null
        ? null
        : resultFeedback({
            test,
            value,
            method,
            age: athlete.age,
            sex: athlete.sex,
            previous,
            norms: station.norms,
            settings: station.settings,
          }),
    [value, method, test, athlete, previous, station.norms, station.settings],
  );

  const setAttempt = (i: number, v: string) => {
    setTyped((xs) => xs.map((x, j) => (j === i ? v : x)));
    setConfirmed(false);
  };
  const needsReason = status === 'injured' || status === 'invalid';
  const canSave =
    !saving &&
    !!measuredOn &&
    (measuredOn === saved?.measuredOn || (measuredOn >= day && measuredOn <= lastDay)) &&
    (status === 'valid'
      ? value !== null && (!feedback?.needsConfirmation || confirmed)
      : !needsReason || reason.trim().length > 0);

  const save = () =>
    onSave({
      id: uuidv7(),
      measuredOn,
      athleteId: athlete.id,
      testVersionId: test.id,
      attempts: status === 'valid' ? attempts : [],
      method,
      status,
      statusReason: needsReason ? reason.trim() : null,
      supersedesId: saved?.id ?? null,
      confirmedOutlier: status === 'valid' && !!feedback?.needsConfirmation && confirmed,
    });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (canSave) save();
      }}
    >
      {saved && (
        <label className="flex flex-col gap-1 text-sm">
          <span>{t('assessment.station.measurementDate')}</span>
          <Input
            type="date"
            required
            value={measuredOn}
            min={saved.measuredOn < day ? saved.measuredOn : day}
            max={saved.measuredOn > lastDay ? saved.measuredOn : lastDay}
            onChange={(e) => setMeasuredOn(e.target.value)}
          />
        </label>
      )}
      {saved && <p className="text-sm text-ink-muted">{t('assessment.station.correcting')}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label={t('assessment.events.status')}
          value={status}
          onChange={(v) => setStatus(v as ResultStatus)}
          options={STATUSES.map((s) => ({ value: s, label: t(`assessment.station.resultStatus.${s}`) }))}
        />
        {test.methods.length > 1 && (
          <SelectField
            label={t('assessment.station.method')}
            value={method}
            onChange={(v) => {
              setMethod(v as MeasurementMethod);
              setConfirmed(false);
            }}
            options={test.methods.map((m) => ({ value: m, label: t(`assessment.method.${m}`) }))}
          />
        )}
      </div>

      {needsReason && (
        <TextField label={t('assessment.station.reason')} value={reason} onChange={setReason} required />
      )}

      {status === 'valid' && (
        <>
          <div className="flex flex-wrap gap-2">
            {typed.map((v, i) => (
              <label key={i} className="flex min-w-24 flex-1 flex-col gap-1 text-sm">
                <span className="text-ink-muted">{t('assessment.station.attempt', { n: i + 1 })}</span>
                <input
                  inputMode="decimal"
                  value={v}
                  onFocus={() => setActive(i)}
                  onChange={(e) => setAttempt(i, e.target.value.replace(/[^\d.]/g, ''))}
                  className={cn(
                    'h-12 rounded-[var(--radius-input)] border bg-surface px-3 text-center text-xl font-semibold tabular',
                    active === i ? 'border-action ring-2 ring-action-soft' : 'border-line-strong',
                  )}
                />
              </label>
            ))}
          </div>
          <p className="text-sm font-medium">
            {value === null
              ? ' '
              : t('assessment.station.counts', { value: fmtValue(value, test.decimals), unit: test.unit })}
          </p>
          {feedback && value !== null && (
            <ValidationStrip
              feedback={feedback}
              value={value}
              method={method}
              unit={test.unit}
              decimals={test.decimals}
              confirmed={confirmed}
              onConfirm={setConfirmed}
            />
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <NumericKeypad
              value={typed[active] ?? ''}
              decimals={test.decimals}
              onChange={(v) => setAttempt(active, v)}
            />
            {method === 'hand_timed' && (
              <Stopwatch
                onUse={(s) => {
                  setAttempt(active, s.toFixed(Math.min(2, test.decimals)));
                  setActive((a) => Math.min(a + 1, test.attempts - 1));
                }}
              />
            )}
          </div>
        </>
      )}

      <Button type="submit" size="lg" disabled={!canSave} loading={saving}>
        {t('assessment.station.save')}
      </Button>
    </form>
  );
}
