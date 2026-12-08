import { useTranslation } from 'react-i18next';
import type { WearableTimeline } from '@khel/core';

export function PersonalPattern({ report }: { report: WearableTimeline }) {
  const { t } = useTranslation(),
    pattern = report.sleepPulse;
  if (!report.metrics.includes('sleepMinutes')) return null;
  const week = report.sleepWeek;
  if (!week && !report.metrics.includes('restingHr')) return null;
  const delta = pattern ? Math.round((pattern.shorter.bpm - pattern.longer.bpm) * 10) / 10 : 0;
  return (
    <section className="rounded-xl border bg-surface p-4">
      {week && (
        <div className="mb-4">
          <h2 className="font-semibold">{t('wearable.weekTitle')}</h2>
          <p>
            {t('wearable.' + (week.minutes > 0 ? 'weekMore' : week.minutes < 0 ? 'weekLess' : 'weekLevel'), {
              minutes: Math.abs(week.minutes),
              days: week.days,
            })}
          </p>
        </div>
      )}
      {report.metrics.includes('restingHr') && (
        <>
          <h2 className="font-semibold">{t('wearable.sleepPulseTitle')}</h2>
          {pattern ? (
            <>
              <p className="my-2 font-semibold">
                {t('wearable.' + (delta > 0 ? 'pulseHigher' : delta < 0 ? 'pulseLower' : 'pulseLevel'), {
                  bpm: Math.abs(delta),
                })}
              </p>
              <p>{t('wearable.sleepSplit', { minutes: pattern.boundary })}</p>
              <div className="my-3 grid grid-cols-2 gap-3">
                {(['shorter', 'longer'] as const).map((key) => (
                  <div key={key} className="rounded-lg border border-line p-3">
                    <p>{t('wearable.' + key)}</p>
                    <strong className="text-xl">{t('wearable.pulseValue', { bpm: pattern[key].bpm })}</strong>
                    <p>{t('wearable.observedDays', { days: pattern[key].days })}</p>
                  </div>
                ))}
              </div>
              {pattern.dailyChange && <p>{t('wearable.dailyPulseChange', pattern.dailyChange)}</p>}
              <p>{t('wearable.patternMeaning')}</p>
            </>
          ) : (
            <p>{t('wearable.patternMissing')}</p>
          )}
        </>
      )}
    </section>
  );
}
