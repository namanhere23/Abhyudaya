import { useTranslation } from 'react-i18next';
import { CircleCheck, CircleDot, TriangleAlert } from 'lucide-react';
import type { Goal, GoalPatch, RoadmapItem } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { fmtDate } from '../../lib/format';
import { fmt } from '../analytics';
import { pick, useLang } from '../registry/shared';

/** Who is acting on goals: the coach accepts and closes; the athlete proposes and may withdraw a proposal. */
export type GoalActor = 'coach' | 'athlete' | 'viewer';

/** One goal: target, progress against elapsed time, milestones and the actions the caller may take. */
export function GoalCard({
  goal: g,
  actor,
  busy,
  onAction,
}: {
  goal: Goal;
  actor: GoalActor;
  busy?: boolean;
  onAction: (patch: GoalPatch) => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const p = g.progress;
  const target =
    g.targetValue !== null
      ? t('profile.goals.target', {
          value: fmt(g.targetValue, 2),
          unit: g.unit ?? '',
          date: fmtDate(g.targetDate),
        })
      : t('profile.goals.targetDateOnly', { date: fmtDate(g.targetDate) });
  const open = g.status === 'active' || g.status === 'proposed';
  const act = (status: GoalPatch['status']) => onAction({ version: g.version, status });
  return (
    <Card
      className="flex flex-col gap-3 px-4 py-3"
      aria-label={pick(lang, g.titleEn, g.titleHi)}
      data-goal={g.id}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-ink">{pick(lang, g.titleEn, g.titleHi)}</h3>
          <p className="text-sm text-ink-muted">{[t(`profile.goals.kind.${g.kind}`), target].join(' · ')}</p>
          {g.baselineValue !== null && (
            <p className="text-xs text-ink-muted">
              {t('profile.goals.baseline', { value: fmt(g.baselineValue, 2), unit: g.unit ?? '' })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone={g.status === 'achieved' ? 'action' : g.status === 'proposed' ? 'insight' : 'neutral'}>
            {t(`profile.goals.status.${g.status}`)}
          </Badge>
          {g.proposedByAthlete && g.status === 'proposed' && <Badge>{t('profile.goals.proposedBy')}</Badge>}
        </div>
      </div>
      <GoalProgressBar goal={g} />
      {open && p.percent !== null && !p.achieved && p.onSchedule !== null && (
        <p className="text-xs text-ink-muted">
          {`${t('profile.goals.expected', { percent: fmt(p.expectedPercent, 0) })} · `}
          <span className={p.onSchedule ? undefined : 'font-semibold text-ink'}>
            {p.onSchedule ? t('profile.goals.onSchedule') : t('profile.goals.behind')}
          </span>
        </p>
      )}
      {g.milestones.length > 0 && (
        <ol className="flex flex-col gap-1 text-sm">
          {g.milestones.map((m) => (
            <li key={m.id} className="flex items-center gap-2">
              {m.reached ? (
                <CircleCheck aria-hidden className="size-4 text-good" />
              ) : (
                <CircleDot aria-hidden className="size-4 text-ink-muted" />
              )}
              <span className={m.reached ? 'text-ink-muted' : 'text-ink'}>
                {pick(lang, m.titleEn, m.titleHi)}
              </span>
              <span className="ms-auto text-xs text-ink-muted tabular">
                {[
                  m.targetValue !== null ? `${fmt(m.targetValue, 2)} ${g.unit ?? ''}` : null,
                  fmtDate(m.dueOn),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {m.reached && <span className="sr-only">{t('profile.goals.roadmap.reached')}</span>}
            </li>
          ))}
        </ol>
      )}
      {open && actor !== 'viewer' && (
        <div className="flex flex-wrap gap-2">
          {actor === 'coach' && g.status === 'proposed' && (
            <Button size="sm" loading={busy} onClick={() => act('active')}>
              {t('profile.goals.accept')}
            </Button>
          )}
          {actor === 'coach' && g.status === 'active' && (
            <>
              <Button size="sm" variant="secondary" loading={busy} onClick={() => act('achieved')}>
                {t('profile.goals.markAchieved')}
              </Button>
              <Button size="sm" variant="ghost" loading={busy} onClick={() => act('missed')}>
                {t('profile.goals.markMissed')}
              </Button>
            </>
          )}
          {(actor === 'coach' || (g.status === 'proposed' && g.proposedByAthlete)) && (
            <Button size="sm" variant="ghost" loading={busy} onClick={() => act('cancelled')}>
              {actor === 'athlete' ? t('profile.goals.withdraw') : t('profile.goals.cancel')}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

/** Progress from baseline to target, with a tick where progress should be by now. */
export function GoalProgressBar({ goal: g }: { goal: Goal }) {
  const { t } = useTranslation();
  const p = g.progress;
  if (p.percent === null)
    return (
      <p className="text-sm text-ink-muted">
        {p.achieved ? t('profile.goals.achievedFlag') : t('profile.goals.progressUnknown')}
      </p>
    );
  const label = p.achieved
    ? t('profile.goals.achievedFlag')
    : t('profile.goals.progress', { percent: fmt(p.percent, 0) });
  return (
    <div className="flex flex-col gap-1">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(p.percent)}
        className="relative h-2 rounded-full bg-sunken"
      >
        <div className="h-2 rounded-full bg-action" style={{ width: `${p.percent}%` }} />
        {g.status === 'active' && !p.achieved && (
          <span
            aria-hidden
            className="absolute -top-1 h-4 w-0.5 bg-ink"
            style={{ insetInlineStart: `${p.expectedPercent}%` }}
          />
        )}
      </div>
      <span className="text-sm text-ink">{label}</span>
    </div>
  );
}

/** Milestones of all open goals in date order: the development roadmap. */
export function Roadmap({ items }: { items: RoadmapItem[] }) {
  const { t } = useTranslation();
  const lang = useLang();
  if (!items.length) return <p className="text-sm text-ink-muted">{t('profile.goals.roadmap.empty')}</p>;
  return (
    <ol
      className="relative flex flex-col gap-4 border-s border-line ps-5"
      aria-label={t('profile.goals.roadmap.title')}
    >
      {items.map((m) => {
        const Icon = m.reached ? CircleCheck : m.overdue ? TriangleAlert : CircleDot;
        return (
          <li key={m.milestoneId} className="relative">
            <Icon
              aria-hidden
              className={`absolute -start-[1.85rem] top-0.5 size-4 bg-surface ${m.reached ? 'text-good' : m.overdue ? 'text-danger' : 'text-ink-muted'}`}
            />
            <p className="text-sm font-medium text-ink">{pick(lang, m.titleEn, m.titleHi)}</p>
            <p className="text-xs text-ink-muted">
              {[
                pick(lang, m.goalTitleEn, m.goalTitleHi),
                m.targetValue !== null ? `${fmt(m.targetValue, 2)} ${m.unit ?? ''}` : null,
                m.reached
                  ? t('profile.goals.roadmap.reached')
                  : m.overdue
                    ? `${t('profile.goals.roadmap.overdue')} · ${fmtDate(m.dueOn)}`
                    : t('profile.goals.roadmap.upcoming', { date: fmtDate(m.dueOn) }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
