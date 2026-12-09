import { watermarkText, formatDateIST, type WearableTimeline } from '@khel/core';
import { translate, type Lang } from '@khel/i18n';
import type { AuthUser } from '../../policy/types';
import { renderReport, num } from '../reports/document';

export function trackerPdf(report: WearableTimeline, user: AuthUser, lang: Lang) {
  const at = new Date(),
    L = (key: string) => translate(lang, 'wearable.' + key);
  return renderReport(
    {
      title: L('title'),
      place: L(report.source),
      period: formatDateIST(report.date),
      periodLabel: L('date'),
      meta: [],
      sections: [
        {
          heading: L('history'),
          paragraph: L('context'),
          table: {
            columns: ['metric', 'current', 'baseline', 'change', 'coverage'].map((k) => ({ label: L(k) })),
            rows: report.evidence.map((r) => [
              L(r.metric),
              num(r.current, 1),
              num(r.baseline, 1),
              num(r.delta, 1),
              r.days + ' / ' + r.window,
            ]),
          },
        },
        ...(report.sleepWeek
          ? [
              {
                heading: L('weekTitle'),
                paragraph: translate(
                  lang,
                  'wearable.' +
                    (report.sleepWeek.minutes > 0
                      ? 'weekMore'
                      : report.sleepWeek.minutes < 0
                        ? 'weekLess'
                        : 'weekLevel'),
                  { minutes: Math.abs(report.sleepWeek.minutes), days: report.sleepWeek.days },
                ),
              },
            ]
          : []),
        ...(report.sleepPulse
          ? [
              {
                heading: L('sleepPulseTitle'),
                paragraph: translate(lang, 'wearable.mobilePattern', {
                  n: report.sleepPulse.shorter.days + report.sleepPulse.longer.days,
                  minutes: report.sleepPulse.boundary,
                  short: report.sleepPulse.shorter.bpm,
                  long: report.sleepPulse.longer.bpm,
                }),
                note: [
                  report.sleepPulse.dailyChange &&
                    translate(lang, 'wearable.dailyPulseChange', report.sleepPulse.dailyChange),
                  L('patternMeaning'),
                ]
                  .filter(Boolean)
                  .join(' '),
              },
            ]
          : []),
      ],
      notes: [],
    },
    watermarkText({
      userName: user.userId,
      positionTitle: user.role,
      at: at.toISOString(),
      exportId: report.connectionId,
    }),
    at,
    lang,
  );
}
