import { useTranslation } from 'react-i18next';
import type { GamProfile } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { pick, useLang } from '../registry/shared';
import { fmtValue } from './shared';

export function StreaksCard({ p }: { p: GamProfile }) {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader title={t('gamification.streaks.title')} />
      <CardBody>
        {p.streaks.length === 0 ? (
          <EmptyState>{t('gamification.streaks.empty')}</EmptyState>
        ) : (
          <ul className="flex flex-col gap-3 text-sm">
            {p.streaks.map((s) => (
              <li key={s.kind} className="flex flex-wrap items-baseline justify-between gap-2">
                <span>{t(`gamification.streaks.${s.kind}`, { defaultValue: s.kind })}</span>
                <span className="flex gap-2">
                  <span className="scoreboard font-semibold">
                    {t('gamification.streaks.current', { n: fmtNumber(s.current) })}
                  </span>
                  <span className="text-ink-muted">
                    {t('gamification.streaks.best', { n: fmtNumber(s.best) })}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

/** The personal-record timeline, newest first. */
export function RecordsTimeline({ p }: { p: GamProfile }) {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <Card>
      <CardHeader title={t('gamification.prs.title')} />
      <CardBody>
        {p.personalRecords.length === 0 ? (
          <EmptyState>{t('gamification.prs.empty')}</EmptyState>
        ) : (
          <ol className="relative flex flex-col gap-3 border-s border-line ps-4 text-sm">
            {p.personalRecords.map((r) => (
              <li key={`${r.testCode}-${r.setOn}-${r.value}`}>
                <span aria-hidden className="absolute -start-1 mt-1.5 size-2 rounded-full bg-action" />
                <p className="font-medium">
                  {pick(lang, r.nameEn, r.nameHi)}
                  <span className="ms-2 text-ink-muted">{fmtDate(r.setOn)}</span>
                  {r.isCurrent && (
                    <Badge tone="action" className="ms-2">
                      {t('gamification.prs.current')}
                    </Badge>
                  )}
                </p>
                <p>
                  {t('gamification.prs.beat', {
                    value: fmtValue(r.value, r.decimals),
                    unit: r.unit,
                    previous: fmtValue(r.previousValue ?? 0, r.decimals),
                  })}
                </p>
              </li>
            ))}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}
