import { watermarkText, type Roadmap } from '@khel/core';
import { translate, type Lang } from '@khel/i18n';
import type { AuthUser } from '../../policy/types';
import { renderReport } from '../reports/document';

export function roadmapPdf(report: Roadmap, user: AuthUser, exportId: string, lang: Lang) {
  const at = new Date(),
    L = (k: string) => translate(lang, 'roadmap.' + k);
  return renderReport(
    {
      title: report.title,
      place: report.competition,
      period: report.date,
      periodLabel: L('meetDate'),
      meta: [[L('goal'), String(report.target)]],
      sections: [
        { heading: L('draft'), paragraph: report.conclusion },
        ...report.sections.map((s) => ({
          heading: s.title,
          paragraph: s.text,
          lines: s.items?.map((i): [string, string] => [i.title, i.text]),
        })),
      ],
      notes: [],
    },
    watermarkText({ userName: user.userId, positionTitle: user.role, at: at.toISOString(), exportId }),
    at,
    lang,
  );
}
