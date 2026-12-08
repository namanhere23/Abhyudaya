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
