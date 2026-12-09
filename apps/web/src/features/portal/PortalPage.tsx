import { Link, useSearchParams } from 'react-router';
import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ConsentPurpose } from '@khel/core';
import type { PortalAthlete, PortalView } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Select } from '../../components/ui/fields';
import { Badge, StatusChip } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { fmt, MetricCard } from '../analytics';
import { PageHeader, pick, useLang } from '../registry/shared';
import { ConsentCard } from './ConsentCard';
import { BreakthroughCoach } from '../video/BreakthroughCoach';
import { CorrectionCard } from './CorrectionCard';
import { GrievanceCard, RequestCard } from './PortalForms';

const WearablesPage = lazy(() => import('../wearables/WearablesPage'));

/** The athlete and guardian portal (PRD S12, FR-ATH-01…05): one page, plain words, the family's own data. */
export function PortalPage({
  embedded = false,
  section,
}: {
  embedded?: boolean;
  section?: 'grievances' | 'requests';
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, me } = useSession();
  const [params, setParams] = useSearchParams();
  const chosen = params.get('athlete');
  const list = useQuery({ queryKey: ['portal', 'athletes'], queryFn: () => client.portal.athletes() });
  const guardian = me?.position.role === 'guardian';
  const title = guardian ? t('portal.guardianTitle') : t('portal.title');

  if (list.isPending) return <Skeleton className="h-96" />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  if (!list.data.length)
    return (
      <div className="flex flex-col gap-5">
        {embedded ? <h2 className="text-lg font-semibold">{title}</h2> : <PageHeader title={title} />}
        <EmptyState>{t('portal.noAthletes')}</EmptyState>
      </div>
    );
  const matched = list.data.find((a) => a.id === chosen);
  if (section && chosen && !matched)
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={title} />
        <EmptyState>{t('portal.childUnavailable')}</EmptyState>
        <Link className="text-action underline" to="/portal">
          {t('nav.portal')}
        </Link>
      </div>
    );
  const current = matched ?? list.data[0]!;
  return (
    <div className="flex flex-col gap-5">
      {embedded ? <h2 className="text-lg font-semibold">{title}</h2> : <PageHeader title={title} />}
      {list.data.length > 1 && (
        <Field label={t('portal.chooseChild')}>
          {({ id }) => (
            <Select
              id={id}
              value={current.id}
              onChange={(e) => {
                const next = new URLSearchParams(params);
                next.set('athlete', e.target.value);
                setParams(next, { replace: true });
              }}
            >
              {list.data.map((a) => (
                <option key={a.id} value={a.id}>
                  {pick(lang, a.nameEn, a.nameHi)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {section === 'grievances' ? (
        <GrievanceCard key={current.id} athleteId={current.id} />
      ) : section === 'requests' ? (
        <RequestCard key={current.id} athleteId={current.id} />
      ) : (
        <AthletePortal key={current.id} athlete={current} />
      )}
    </div>
  );
}

function AthletePortal({ athlete }: { athlete: PortalAthlete }) {
  const { t } = useTranslation();
  const { client, me } = useSession();
  const [trackerOpen, setTrackerOpen] = useState(false);
  const q = useQuery({
    queryKey: ['portal', 'view', athlete.id],
    queryFn: () => client.portal.view(athlete.id),
  });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const v = q.data;
  return (
    <div className="flex flex-col gap-4">
      <Header v={v} />
      {me?.position.role === 'athlete' && (
        <details
          onToggle={(event) => setTrackerOpen(event.currentTarget.open)}
          className="rounded-xl border bg-surface p-4"
        >
          <summary className="cursor-pointer font-semibold">{t('wearable.tab')}</summary>
          {trackerOpen && (
            <Suspense fallback={<Skeleton className="h-32" />}>
              <WearablesPage athleteId={athlete.id} />
            </Suspense>
          )}
        </details>
      )}
      {athlete.consentPurposes.includes('video') && (
        <BreakthroughCoach key={athlete.id} athlete={athlete.id} portal />
      )}
      {v.metrics.length > 0 && (
        <section aria-labelledby="portal-metrics" className="flex flex-col gap-2">
          <h2 id="portal-metrics" className="text-base font-semibold">
            {t('portal.metrics')}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {v.metrics.map((m) => (
              <MetricCard key={m.code} athleteId={v.athlete.id} m={m} />
            ))}
          </div>
        </section>
      )}
      {athlete.consentPurposes.includes('video') && (
        <BreakthroughCoach key={athlete.id} athlete={athlete.id} portal />
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <AchievementsCard v={v} />
        <TestsCard v={v} />
        <GoalsCard v={v} />
        <UpcomingCard v={v} />
        <SummaryCard v={v} />
        <ContactCard v={v} />
        <ConsentCard
          athleteId={athlete.id}
          purposes={athlete.consentPurposes as ConsentPurpose[]}
          effectHours={v.withdrawalEffectHours}
        />
        <GrievanceCard athleteId={athlete.id} />
        <CorrectionCard athleteId={athlete.id} />
        <RequestCard athleteId={athlete.id} />
      </div>
    </div>
  );
}

function Header({ v }: { v: PortalView }) {
  const { t } = useTranslation();
  const lang = useLang();
  const a = v.athlete;
  const facts = [
    t('profile.age', { age: a.age }),
    a.sportName ? pick(lang, a.sportName, a.sportNameHi) : null,
    a.institutionName ? pick(lang, a.institutionName, a.institutionNameHi) : null,
    a.coach ? t('profile.coach', { name: pick(lang, a.coach.nameEn, a.coach.nameHi) }) : null,
  ].filter(Boolean);
  return (
    <Card>
      <CardBody className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">{pick(lang, a.nameEn, a.nameHi)}</h2>
          <p className="text-sm text-ink-muted">
            <span className="tabular">{a.humanId}</span> · {facts.join(' · ')}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {v.status ? (
            <>
              <StatusChip status={v.status.status} />
              {v.status.reason && (
                <p className="text-xs text-ink-muted">
                  {t(`analytics.reasons.${v.status.reason}`, { defaultValue: v.status.reason })}
                </p>
              )}
            </>
          ) : (
            <p className="max-w-[40ch] text-sm text-ink-muted">{t('portal.statusNone')}</p>
          )}
        </div>
        {v.wellness.enabled && (
          <p className="w-full text-sm text-ink-muted">
            <span className="font-medium text-ink">{t('portal.wellness')}: </span>
            {v.wellness.lastCheckinOn
              ? t('portal.wellnessDone', { date: fmtDate(v.wellness.lastCheckinOn) })
              : t('portal.wellnessDue')}
          </p>
        )}
      </CardBody>
    </Card>
  );
}

function TestsCard({ v }: { v: PortalView }) {
  const { t } = useTranslation();
  const lang = useLang();
  if (!v.tests.length) return null;
  return (
    <Card>
      <CardHeader title={t('portal.tests')} />
      <CardBody>
        <ul className="flex flex-col divide-y divide-line text-sm">
          {v.tests.map((x) => (
            <li key={x.testCode} className="flex flex-wrap justify-between gap-2 py-2">
              <span className="font-medium">{pick(lang, x.nameEn, x.nameHi)}</span>
              <span className="tabular">
                {fmt(x.value, x.decimals)} {x.unit}
              </span>
              <span className="w-full text-ink-muted">
                {t('portal.percentile', { p: fmt(x.percentile, 0) })}
              </span>
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  );
}

function GoalsCard({ v }: { v: PortalView }) {
  const { t } = useTranslation();
  const lang = useLang();
  const next = v.nextTarget;
  return (
    <Card>
      <CardHeader title={t('portal.goals')} />
      <CardBody className="flex flex-col gap-3 text-sm">
        {next && (
          <p>
            <span className="font-medium">{t('portal.nextTarget')}: </span>
            {t('portal.nextTargetLine', {
              title: pick(lang, next.titleEn, next.titleHi),
              date: fmtDate(next.dueOn),
            })}
          </p>
        )}
        {v.goals.length ? (
          <ul className="flex flex-col divide-y divide-line">
            {v.goals.map((g) => (
              <li key={g.id} className="py-2">
                <p className="font-medium">{pick(lang, g.titleEn, g.titleHi)}</p>
                {g.percent !== null && (
                  <p className="text-ink-muted">
                    {t('portal.goalProgress', { percent: fmt(g.percent, 0), date: fmtDate(g.targetDate) })}
                  </p>
                )}
                {g.notes && <p className="text-ink-muted">{t('portal.coachNote', { note: g.notes })}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-muted">{t('portal.noGoals')}</p>
        )}
      </CardBody>
    </Card>
  );
}

function UpcomingCard({ v }: { v: PortalView }) {
  const { t } = useTranslation();
  const lang = useLang();
  const none = !v.upcomingTests.length && !v.upcomingCompetitions.length;
  return (
    <Card>
      <CardHeader title={t('portal.upcomingTests')} />
      <CardBody className="flex flex-col gap-3 text-sm">
        {none && <p className="text-ink-muted">{t('portal.nothingScheduled')}</p>}
        <ul className="flex flex-col gap-1">
          {v.upcomingTests.map((e) => (
            <li key={e.id} className="flex justify-between gap-2">
              <span>{e.name ?? pick(lang, e.batteryNameEn, e.batteryNameHi)}</span>
              <span className="tabular text-ink-muted">{fmtDate(e.scheduledOn)}</span>
            </li>
          ))}
        </ul>
        {v.upcomingCompetitions.length > 0 && (
          <>
            <h3 className="font-semibold">{t('portal.upcomingCompetitions')}</h3>
            <ul className="flex flex-col gap-1">
              {v.upcomingCompetitions.map((c) => (
                <li key={c.id} className="flex justify-between gap-2">
                  <span>{pick(lang, c.name, c.nameHi)}</span>
                  <span className="tabular text-ink-muted">{fmtDate(c.startOn)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardBody>
    </Card>
  );
}

function SummaryCard({ v }: { v: PortalView }) {
  const { t } = useTranslation();
  const lang = useLang();
  const s = v.summaries.find((x) => x.lang === lang) ?? v.summaries[0];
  return (
    <Card>
      <CardHeader title={t('portal.summary')} description={s?.period ?? undefined} />
      <CardBody className="text-sm">
        {s ? (
          <p className="leading-relaxed whitespace-pre-line">{s.text}</p>
        ) : (
          <p className="text-ink-muted">{t('portal.noSummary')}</p>
        )}
      </CardBody>
    </Card>
  );
}

function AchievementsCard({ v }: { v: PortalView }) {
  const { t } = useTranslation();
  const lang = useLang();
  const g = v.gamification;
  if (!g) return null;
  const scope = (s: string) => t(`portal.scope.${s}`, { defaultValue: s });
  return (
    <Card>
      <CardHeader
        title={t('portal.achievements')}
        description={
          g.level
            ? `${t('portal.level', { level: g.level.level, name: pick(lang, g.level.nameEn, g.level.nameHi) })} · ${t('portal.xp', { xp: fmt(g.xp) })}`
            : t('portal.xp', { xp: fmt(g.xp) })
        }
      />
      <CardBody className="flex flex-col gap-3 text-sm">
        <div className="flex flex-wrap gap-1.5">
          {g.badges.length ? (
            g.badges.map((b) => <Badge key={b.code}>{pick(lang, b.nameEn, b.nameHi)}</Badge>)
          ) : (
            <span className="text-ink-muted">{t('portal.noBadges')}</span>
          )}
        </div>
        {g.personalRecords.length > 0 && (
          <section>
            <h3 className="mb-1 font-semibold">{t('portal.personalRecords')}</h3>
            <ul className="flex flex-col gap-1">
              {g.personalRecords.map((p) => (
                <li key={p.testCode} className="flex justify-between gap-2">
                  <span>{pick(lang, p.nameEn, p.nameHi)}</span>
                  <span className="tabular">
                    {fmt(p.value, p.decimals)} {p.unit}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {g.records.length > 0 && (
          <section>
            <h3 className="mb-1 font-semibold">{t('portal.records')}</h3>
            <ul className="flex flex-col gap-1">
              {g.records.map((r) => (
                <li key={`${r.testCode}-${r.scopeLevel}`}>
                  <span className="font-medium">{pick(lang, r.nameEn, r.nameHi)}: </span>
                  {r.held
                    ? t('portal.recordHeld', { scope: scope(r.scopeLevel) })
                    : t('portal.recordGap', {
                        scope: scope(r.scopeLevel),
                        value: fmt(r.value, r.decimals),
                        best: fmt(r.best, r.decimals),
                        unit: r.unit,
                      })}
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardBody>
    </Card>
  );
}

function ContactCard({ v }: { v: PortalView }) {
  const { t } = useTranslation();
  const lang = useLang();
  const c = v.contact;
  if (!c) return null;
  return (
    <Card>
      <CardHeader title={t('portal.contact')} />
      <CardBody className="flex flex-col gap-1 text-sm">
        <p className="font-medium">{pick(lang, c.name, c.nameHi)}</p>
        {c.address && <p className="text-ink-muted">{c.address}</p>}
        {c.head && (
          <p>
            {t('portal.contactHead', {
              title: pick(lang, c.head.title, c.head.titleHi),
              name: pick(lang, c.head.name, c.head.nameHi),
            })}
          </p>
        )}
        {c.head?.phone && (
          <a className="self-start font-medium text-action underline" href={`tel:${c.head.phone}`}>
            {t('portal.call', { phone: c.head.phone })}
          </a>
        )}
      </CardBody>
    </Card>
  );
}
