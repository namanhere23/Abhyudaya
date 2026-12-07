import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { AthleteDashboard } from '@khel/api-client';
import { Chart } from '../../components/charts/Chart';
import { Sparkline } from '../../components/charts/Sparkline';
import { lineSpec, withReferenceLines, type ChartPalette } from '../../components/charts/presets';
import { PercentileBar } from '../../components/data/PercentileBar';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Avatar } from '../../components/ui/misc';
import { Badge, StatusChip } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { FocusCard, fmt, MetricCard } from '../analytics';
import { pick, useLang } from '../registry/shared';

/** The athlete's individual performance dashboard (PRD S5): the profile's first tab. */
export function DashboardTab({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['insights', 'dashboard', athleteId],
    queryFn: () => client.insights.dashboard(athleteId),
  });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data;
  const a = d.analytics;
  return (
    <div className="flex flex-col gap-4">
      <HeaderCard d={d} />
      {a && (
        <section aria-labelledby="dash-metrics" className="flex flex-col gap-2">
          <h2 id="dash-metrics" className="text-base font-semibold text-ink">
            {t('profile.metricsTitle')}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {a.metrics.map((m) => (
              <MetricCard key={m.code} athleteId={athleteId} m={m} />
            ))}
          </div>
        </section>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {d.trajectory && d.trajectory.points.length > 1 && <TrajectoryCard d={d} />}
        {a && a.tests.some((x) => !x.isGrowth) && <LatestResultsCard d={d} />}
        {a && <FocusCard a={a} />}
        {d.training && <TrainingCard d={d} />}
        {d.goals && <GoalsSummaryCard d={d} />}
        <CompetitionsCard d={d} />
        {d.cases && <CasesCard d={d} />}
        {d.gamification && <GamificationCard d={d} />}
      </div>
    </div>
  );
}

function HeaderCard({ d }: { d: AthleteDashboard }) {
  const { t } = useTranslation();
  const lang = useLang();
  const h = d.header;
  const name = pick(lang, h.nameEn, h.nameHi);
  const facts = [
    t('profile.age', { age: h.age }),
    h.sportName ? pick(lang, h.sportName, h.sportNameHi) : null,
    h.institutionName ? pick(lang, h.institutionName, h.institutionNameHi) : null,
    h.squad?.name ?? null,
    h.coach ? t('profile.coach', { name: pick(lang, h.coach.nameEn, h.coach.nameHi) }) : t('profile.noCoach'),
  ].filter(Boolean);
  const m = d.analytics?.maturity;
  const ra = d.analytics?.relativeAge;
  return (
    <Card>
      <CardBody className="flex flex-wrap items-start gap-4">
        {h.photoUrl ? (
          <img src={h.photoUrl} alt="" className="size-16 rounded-full object-cover" />
        ) : (
          <Avatar name={h.nameEn} size={64} />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold text-ink">{name}</p>
          <p className="text-sm text-ink-muted">
            <span className="tabular">{h.humanId}</span>
            {lang === 'en' && h.nameHi && <span lang="hi">{` · ${h.nameHi}`}</span>}
          </p>
          <p className="mt-1 text-sm text-ink">{facts.join(' · ')}</p>
          {(m || ra) && (
            <p className="mt-1 text-xs text-ink-muted">
              {[
                m ? t(`analytics.maturity.${m.category}`) : null,
                ra ? t('analytics.relativeAge', { quarter: ra.quarter, cutoff: ra.cutoff }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
        {d.status && (
          <div className="flex max-w-sm flex-col items-start gap-1">
            <StatusChip status={d.status.status} />
            {d.status.reason && (
              <p className="text-sm text-ink">
                {t(`analytics.reasons.${d.status.reason}`, { defaultValue: d.status.reason })}
              </p>
            )}
            <p className="text-xs text-ink-muted">
              {t('analytics.statusAsOf', { date: fmtDate(d.status.cycleEnd) })}
            </p>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function TrajectoryCard({ d }: { d: AthleteDashboard }) {
  const { t } = useTranslation();
  const tr = d.trajectory!;
  const recent = tr.points.slice(-2);
  const stalledNow =
    recent.length === 2 && recent.every((x) => x.c !== null && x.c <= tr.expected.watchBelow);
  const build = useCallback(
    (p: ChartPalette) =>
      withReferenceLines(
        lineSpec(
          {
            categories: tr.points.map((x) => fmtDate(x.cycleEnd)),
            series: [{ name: t('profile.trajectory.series'), values: tr.points.map((x) => x.c) }],
            labels: { category: t('analytics.cycle') },
          },
          p,
        ),
        [
          { value: tr.expected.watchBelow, label: t('profile.trajectory.watch') },
          { value: tr.expected.stalledBelow, label: t('profile.trajectory.stalled') },
        ],
        p,
        { from: tr.expected.watchBelow, to: 2, label: t('profile.trajectory.expected') },
      ),
    [t, tr],
  );
  return (
    <Chart
      title={stalledNow ? t('profile.trajectory.titleStalled') : t('profile.trajectory.title')}
      build={build}
      height={240}
      definition={t('profile.trajectory.definition', {
        watch: tr.expected.watchBelow,
        stalled: tr.expected.stalledBelow,
      })}
      dataAsOf={tr.points.at(-1)?.cycleEnd}
      exportName="progress-trajectory"
    />
  );
}

function LatestResultsCard({ d }: { d: AthleteDashboard }) {
  const { t } = useTranslation();
  const lang = useLang();
  const tests = d.analytics!.tests.filter((x) => !x.isGrowth);
  return (
    <Card>
      <CardHeader title={t('profile.latestResults')} description={t('profile.latestResultsHint')} />
      <CardBody className="flex flex-col gap-3">
        {tests.map((x) => (
          <PercentileBar
            key={x.testCode}
            percentile={x.percentile}
            label={pick(lang, x.nameEn, x.nameHi)}
            valueText={`${fmt(x.value, x.decimals)} ${x.unit}`}
          />
        ))}
      </CardBody>
    </Card>
  );
}

function TrainingCard({ d }: { d: AthleteDashboard }) {
  const { t } = useTranslation();
  const tr = d.training!;
  const w = tr.last4Weeks;
  return (
    <Card>
      <CardHeader title={t('profile.training.title')} />
      <CardBody className="flex flex-wrap items-end justify-between gap-4 text-sm">
        <div>
          <p className="text-xs text-ink-muted">{t('profile.training.attendance')}</p>
          {w.rate !== null ? (
            <p className="scoreboard text-3xl">{`${Math.round(w.rate * 100)}%`}</p>
          ) : (
            <p className="text-ink-muted">{t('profile.training.noSessions')}</p>
          )}
          {w.sessions > 0 && (
            <p className="text-xs text-ink-muted tabular">{`${w.attended}/${w.sessions}`}</p>
          )}
        </div>
        {tr.weeklyLoad.length > 1 && (
          <div>
            <p className="text-xs text-ink-muted">{t('profile.training.load')}</p>
            <Sparkline
              values={tr.weeklyLoad.map((x) => x.load)}
              label={t('profile.training.load')}
              width={160}
            />
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function GoalsSummaryCard({ d }: { d: AthleteDashboard }) {
  const { t } = useTranslation();
  const lang = useLang();
  const g = d.goals!;
  return (
    <Card>
      <CardHeader
        title={t('profile.goalsSummary.title')}
        actions={
          <Link
            to="?tab=goals"
            className="text-sm font-medium text-action underline-offset-2 hover:underline"
          >
            {t('profile.goalsSummary.open')}
          </Link>
        }
      />
      <CardBody className="text-sm">
        {g.active + g.proposed === 0 ? (
          <p className="text-ink-muted">{t('profile.goalsSummary.none')}</p>
        ) : (
          <>
            <p>{t('profile.goalsSummary.counts', { active: g.active, proposed: g.proposed })}</p>
            {g.next && (
              <p className="mt-1 text-ink-muted">
                {t('profile.goalsSummary.next', {
                  title: pick(lang, g.next.titleEn, g.next.titleHi),
                  date: fmtDate(g.next.dueOn),
                })}
              </p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}

function CompetitionsCard({ d }: { d: AthleteDashboard }) {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <Card>
      <CardHeader title={t('profile.competitions.title')} />
      <CardBody className="text-sm">
        {d.competitions.length === 0 ? (
          <p className="text-ink-muted">{t('profile.competitions.empty')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {d.competitions.map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span>
                  <span className="font-medium text-ink">
                    {pick(lang, c.competitionName, c.competitionNameHi)}
                  </span>
                  <span className="block text-xs text-ink-muted">
                    {`${pick(lang, c.eventName, c.eventNameHi)} · ${fmtDate(c.startOn)}`}
                  </span>
                </span>
                <span className="flex items-center gap-2 tabular">
                  {c.performance !== null && `${fmt(c.performance, 2)} ${c.unit ?? ''}`}
                  {c.rank !== null && <span>{t('profile.competitions.rank', { rank: c.rank })}</span>}
                  {c.medal && <Badge>{t(`profile.competitions.medal.${c.medal}`)}</Badge>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function CasesCard({ d }: { d: AthleteDashboard }) {
  const { t } = useTranslation();
  const c = d.cases!;
  return (
    <Card>
      <CardHeader title={t('profile.cases.title')} />
      <CardBody className="text-sm">
        {c.open === 0 ? (
          <p className="text-ink-muted">{t('profile.cases.empty')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {c.items.map((x) => (
              <li key={x.id} className="flex flex-wrap justify-between gap-2">
                <span className="font-medium text-ink">{x.type}</span>
                <span className="text-xs text-ink-muted">
                  {t('profile.cases.due', { date: fmtDate(x.deadlineAt) })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function GamificationCard({ d }: { d: AthleteDashboard }) {
  const { t } = useTranslation();
  const g = d.gamification!;
  const empty = g.recentAwards.length === 0 && g.personalRecords === 0;
  return (
    <Card>
      <CardHeader
        title={t('profile.gamification.title')}
        actions={
          <Link
            to={`/athletes/${d.header.id}/achievements`}
            className="text-sm font-medium text-action hover:underline"
          >
            {t('profile.gamification.open')}
          </Link>
        }
      />
      <CardBody className="text-sm">
        {empty ? (
          <EmptyState>{t('profile.gamification.empty')}</EmptyState>
        ) : (
          <>
            <p>{t('profile.gamification.records', { count: g.personalRecords })}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {g.recentAwards.map((a) => (
                <li key={`${a.badgeCode}-${a.awardedAt}`}>
                  <Badge>{a.badgeCode}</Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardBody>
    </Card>
  );
}
