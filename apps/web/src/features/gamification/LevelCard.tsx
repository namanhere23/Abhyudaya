import { useTranslation } from 'react-i18next';
import type { GamProfile } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { ProgressRing } from '../../components/ui/misc';
import { EmptyState } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { pick, useLang } from '../registry/shared';

/** Level, XP and the most recent XP events. */
export function LevelCard({ p }: { p: GamProfile }) {
  const { t } = useTranslation();
  const lang = useLang();
  const l = p.level;
  return (
    <Card>
      <CardHeader
        title={
          l
            ? t('gamification.level.label', { level: l.level, name: pick(lang, l.nameEn, l.nameHi) })
            : t('gamification.title')
        }
      />
      <CardBody className="flex flex-col items-start gap-4">
        {l && (
          <div className="flex items-center gap-4">
            <ProgressRing value={l.progress} max={1} size={88} label={t('gamification.level.ring')} />
            <div className="text-sm">
              <p className="scoreboard text-2xl font-semibold">{fmtNumber(p.xp.total)} XP</p>
              <p className="text-ink-muted">
                {l.nextMinXp !== null
                  ? t('gamification.level.next', {
                      xp: fmtNumber(l.nextMinXp - p.xp.total),
                      name: pick(lang, l.nextNameEn, l.nextNameHi),
                    })
                  : t('gamification.level.top')}
              </p>
              <p className="text-ink-muted">
                {t('gamification.level.season', {
                  xp: fmtNumber(p.xp.season),
                  from: fmtDate(p.xp.seasonStart),
                })}
              </p>
            </div>
          </div>
        )}
        <details className="w-full border-t border-line pt-2" open={l ? undefined : true}>
          <summary className="cursor-pointer py-1 text-sm font-semibold text-action">
            {t('gamification.recent.title')}
          </summary>
          {p.recentXp.length === 0 ? (
            <EmptyState>{t('gamification.recent.empty')}</EmptyState>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {p.recentXp.map((x, i) => (
                <li key={`${x.source}-${x.earnedOn}-${i}`} className="flex justify-between gap-3 py-1.5">
                  <span>
                    {t(`gamification.source.${x.source}`, { defaultValue: x.source })}
                    <span className="ms-2 text-ink-muted">{fmtDate(x.earnedOn)}</span>
                  </span>
                  <span className="scoreboard font-medium">+{fmtNumber(x.xp)}</span>
                </li>
              ))}
            </ul>
          )}
        </details>
      </CardBody>
    </Card>
  );
}
