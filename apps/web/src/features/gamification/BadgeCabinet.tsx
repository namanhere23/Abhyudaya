import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { BadgeView, GamProfile } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { cn } from '../../lib/cn';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { iconFor, TIER_RING } from './shared';

/** Every badge, earned or locked, grouped by category, with progress toward simple goals. */
export function BadgeCabinet({ p, own }: { p: GamProfile; own: boolean }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const seen = useMutation({
    mutationFn: () => client.gamification.markSeen(p.subjectType, p.subjectId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['gamification', 'profile'] }),
  });
  const earned = p.badges.filter((b) => b.earned).length;
  const categories = [...new Set(p.badges.map((b) => b.category))];
  const unseen = own && p.badges.some((b) => b.unseen);
  return (
    <Card>
      <CardHeader
        title={t('gamification.badges.title')}
        description={t('gamification.badges.earned', { n: earned, total: p.badges.length })}
        actions={
          unseen && (
            <Button size="sm" variant="secondary" onClick={() => seen.mutate()} disabled={seen.isPending}>
              {t('gamification.badges.markSeen')}
            </Button>
          )
        }
      />
      <CardBody className="flex flex-col gap-5">
        {categories.map((c) => (
          <section key={c} aria-labelledby={`badge-cat-${c}`}>
            <h3 id={`badge-cat-${c}`} className="mb-2 text-sm font-semibold">
              {t(`gamification.category.${c}`, { defaultValue: c })}
            </h3>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {p.badges
                .filter((b) => b.category === c)
                .map((b) => (
                  <BadgeTile key={b.code} b={b} />
                ))}
            </ul>
          </section>
        ))}
      </CardBody>
    </Card>
  );
}

function BadgeTile({ b }: { b: BadgeView }) {
  const { t } = useTranslation();
  const lang = useLang();
  const Icon = iconFor(b.icon);
  const pct = b.progress ? Math.min(1, b.progress.current / b.progress.target) : 0;
  return (
    <li
      aria-label={`${pick(lang, b.nameEn, b.nameHi)}: ${b.earned ? t('gamification.badges.times', { count: b.times }) : t('gamification.badges.locked')}`}
      className={cn(
        'flex gap-3 rounded-lg border border-line p-3',
        b.earned ? 'bg-surface' : 'bg-sunken text-ink-muted',
      )}
    >
      <span
        className={cn(
          'grid size-11 shrink-0 place-items-center rounded-full ring-2',
          b.earned ? cn('bg-action-soft text-action', TIER_RING[b.tier]) : 'ring-line opacity-60',
        )}
      >
        <Icon aria-hidden className="size-5" />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="flex flex-wrap items-center gap-1.5 font-medium text-ink">
          {pick(lang, b.nameEn, b.nameHi)}
          {b.unseen && <Badge tone="action">{t('gamification.badges.new')}</Badge>}
        </p>
        <p className="mt-0.5">{pick(lang, b.descriptionEn, b.descriptionHi)}</p>
        <p className="mt-1 flex flex-wrap gap-1.5">
          <Badge tone={b.tier === 'gold' || b.tier === 'platinum' ? 'insight' : 'neutral'}>
            {t(`gamification.tier.${b.tier}`)}
          </Badge>
          <Badge>{t('gamification.badges.xp', { xp: fmtNumber(b.xp) })}</Badge>
          {b.repeatable !== 'once' && <Badge>{t(`gamification.badges.repeat.${b.repeatable}`)}</Badge>}
        </p>
        {b.earned ? (
          <p className="mt-1 text-xs text-ink-muted">
            {t('gamification.badges.times', { count: b.times })}
            {b.lastAwardedAt && ` · ${t('gamification.badges.earnedOn', { date: fmtDate(b.lastAwardedAt) })}`}
          </p>
        ) : (
          b.progress && (
            <div className="mt-2">
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={b.progress.target}
                aria-valuenow={b.progress.current}
                aria-label={pick(lang, b.nameEn, b.nameHi)}
                className="h-1.5 overflow-hidden rounded-full bg-line"
              >
                <div className="h-full rounded-full bg-action" style={{ width: `${pct * 100}%` }} />
              </div>
              <p className="mt-1 text-xs">
                {t('gamification.badges.progress', {
                  current: fmtNumber(b.progress.current, Number.isInteger(b.progress.current) ? 0 : 2),
                  target: fmtNumber(b.progress.target, Number.isInteger(b.progress.target) ? 0 : 2),
                })}
              </p>
            </div>
          )
        )}
      </div>
    </li>
  );
}
