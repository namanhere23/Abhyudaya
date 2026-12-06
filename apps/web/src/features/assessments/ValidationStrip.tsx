import { useTranslation } from 'react-i18next';
import { CircleAlert, Star } from 'lucide-react';
import type { MeasurementMethod, ResultFeedback } from '@khel/core';
import { Checkbox } from '../../components/ui/fields';
import { fmtChange, fmtValue } from './shared';

/**
 * Instant feedback under the attempts (FR-ASM-04, FR-ASM-05), computed on the device with the same core
 * function the server runs: the plausible range, the change since last time in typical errors, the age-sex
 * percentile and the exceptional flag. An implausible value or a big change needs the tester to confirm.
 */
export function ValidationStrip({
  feedback,
  value,
  method,
  unit,
  decimals,
  confirmed,
  onConfirm,
}: {
  feedback: ResultFeedback;
  value: number;
  method: MeasurementMethod;
  unit: string;
  decimals: number;
  confirmed: boolean;
  onConfirm: (v: boolean) => void;
}) {
  const { t } = useTranslation();
  const f = feedback;
  const lines: { key: string; text: string; warn?: boolean }[] = [];
  if (method === 'hand_timed' && f.adjustedValue !== value)
    lines.push({
      key: 'adjusted',
      text: t('assessment.check.adjusted', {
        raw: fmtValue(value, decimals),
        value: fmtValue(f.adjustedValue, decimals),
      }),
    });
  if (f.band)
    lines.push({
      key: 'band',
      text: f.implausible
        ? t('assessment.check.outside')
        : t('assessment.check.band', {
            min: fmtValue(f.band.min, decimals),
            max: fmtValue(f.band.max, decimals),
            unit,
          }),
      warn: f.implausible,
    });
  lines.push(
    f.change === null
      ? { key: 'change', text: t('assessment.check.first') }
      : {
          key: 'change',
          text: f.bigChange
            ? `${t('assessment.check.change', {
                change: fmtChange(f.change, decimals),
                unit,
                te: f.changeTypicalErrors,
              })}. ${t('assessment.check.bigChange')}`
            : t('assessment.check.change', {
                change: fmtChange(f.change, decimals),
                unit,
                te: f.changeTypicalErrors,
              }),
          warn: f.bigChange,
        },
  );
  lines.push({
    key: 'percentile',
    text:
      f.percentile === null
        ? t('assessment.check.noNorms')
        : `${t('assessment.check.percentile', { value: Math.round(f.percentile) })}${
            f.provisionalNorm ? ` (${t('assessment.check.provisional')})` : ''
          }`,
  });

  return (
    <div
      aria-live="polite"
      data-testid="validation-strip"
      className={
        f.needsConfirmation
          ? 'flex flex-col gap-2 rounded-[var(--radius-card)] border border-watch bg-watch-soft p-3'
          : 'flex flex-col gap-2 rounded-[var(--radius-card)] border border-line bg-sunken p-3'
      }
    >
      <ul className="flex flex-col gap-1 text-sm">
        {lines.map((l) => (
          <li key={l.key} className={l.warn ? 'flex items-start gap-1.5 font-medium' : 'text-ink-muted'}>
            {l.warn && <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />}
            {l.text}
          </li>
        ))}
      </ul>
      {f.exceptional && (
        <p className="flex items-start gap-1.5 text-sm font-medium">
          <Star aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t('assessment.check.exceptional')}
        </p>
      )}
      {f.needsConfirmation && (
        <Checkbox checked={confirmed} onCheckedChange={onConfirm} label={t('assessment.check.confirm')} />
      )}
    </div>
  );
}
