import { lazy, Suspense } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';
import { ageInYears, journeyPath } from '@khel/core';
import { Breadcrumbs } from '../../components/ui/misc';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { Tabs } from '../../components/ui/Tabs';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { ConsentSection, EnrolmentsSection, GuardiansSection, IdCardSection } from './athlete-sections';
import { ConsentBadge, pick, useLang } from './shared';

// P11: the athlete dashboard, goals with the roadmap, and history.
const JourneyTab = lazy(() => import('./JourneyTab'));
const WearablesPage = lazy(() => import('../wearables/WearablesPage'));
const profile = () => import('../athlete-profile');
const HandoverTab = lazy(() => import('../handovers/HandoverTab'));
const DashboardTab = lazy(() => profile().then((m) => ({ default: m.DashboardTab })));
const GoalsTab = lazy(() => profile().then((m) => ({ default: m.GoalsTab })));
const HistoryTab = lazy(() => profile().then((m) => ({ default: m.HistoryTab })));
const AthleteVideosTab = lazy(() => import('../video').then((m) => ({ default: m.AthleteVideosTab })));
const AthleteSummaryTab = lazy(() => import('../narratives').then((m) => ({ default: m.AthleteSummaryTab })));
// P08: attendance, load and wellness, loaded only when the tab opens.
const AthleteTrainingTab = lazy(() => import('../training').then((m) => ({ default: m.AthleteTrainingTab })));
// P10: status, the four metrics, gaps, focus areas and maturity.
const PerformanceTab = lazy(() => import('../analytics').then((m) => ({ default: m.PerformanceTab })));
// P09: test results with corrections and verification.
const AthleteResultsTab = lazy(() =>
  import('../assessments').then((m) => ({ default: m.AthleteResultsTab })),
);

/** Athlete profile (registry view): identity, guardians, enrolment history, consent and ID card. */
export function AthleteProfilePage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  // The open tab lives in the URL so other blocks (and shared links) can open a tab directly.
  const [params, setParams] = useSearchParams();
  const q = useQuery({
    queryKey: ['registry', 'athlete', id],
    queryFn: () => client.registry.athletes.get(id),
  });

  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const a = q.data;
  const current = a.enrolments.find((e) => e.isPrimary && (e.status === 'active' || e.status === 'on_leave'));
  const manage = can('athletes.manage') !== undefined;
  const consent = can('consent.manage') !== undefined;

  const facts: [string, string][] = [
    [
      t('registry.fields.dateOfBirth'),
      `${fmtDate(a.dateOfBirth)} (${t('registry.yearsOld', { n: ageInYears(a.dateOfBirth, new Date()) })})`,
    ],
    [t('registry.fields.sex'), t(`sex.${a.sex}`)],
    [
      t('registry.fields.institution'),
      current ? pick(lang, current.institutionName, current.institutionNameHi) : '—',
    ],
    [t('registry.fields.sport'), current ? pick(lang, current.sportName, current.sportNameHi) : '—'],
    [t('registry.fields.squad'), current?.squadName ?? '—'],
    [t('registry.fields.phone'), a.maskedFields?.includes('phone') ? t('registry.masked') : (a.phone ?? '—')],
    [t('registry.fields.school'), [a.school, a.schoolClass].filter(Boolean).join(', ') || '—'],
    [t('registry.fields.para'), a.paraClassification ?? '—'],
  ];

  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs items={[{ label: t('nav.athletes'), to: '/athletes' }, { label: a.humanId }]} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{pick(lang, a.nameEn, a.nameHi)}</h1>
          <p className="mt-1 text-ink-muted">
            <span className="tabular">{a.humanId}</span>
            {lang === 'en' && a.nameHi && <span lang="hi"> · {a.nameHi}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {a.status !== 'active' && <Badge>{t(`registry.athleteStatus.${a.status}`)}</Badge>}
          {current?.status === 'on_leave' && (
            <Badge tone="insight">{t('registry.enrolment.status.on_leave')}</Badge>
          )}
          <ConsentBadge status={a.consentStatus} />
        </div>
      </header>
      <Tabs
        label={t('registry.athletes.profile')}
        value={params.get('tab') ?? 'dashboard'}
        onValueChange={(v) => setParams((p) => ({ ...Object.fromEntries(p), tab: v }), { replace: true })}
        items={[
          {
            value: 'dashboard',
            label: t('profile.tabs.dashboard'),
            content: (
              <Suspense fallback={<Skeleton className="h-64" />}>
                <DashboardTab athleteId={a.id} />
              </Suspense>
            ),
          },
          {
            value: 'journey',
            label: t('journey.title'),
            content: (
              <Suspense fallback={<Skeleton className="h-48" />}>
                <JourneyTab key={a.id} athlete={a} />
              </Suspense>
            ),
          },
          ...(can('wearables.view') !== undefined
            ? [
                {
                  value: 'tracker',
                  label: t('wearable.tab'),
                  content: (
                    <Suspense fallback={<Skeleton className="h-64" />}>
                      <WearablesPage athleteId={a.id} />
                    </Suspense>
                  ),
                },
              ]
            : []),
          {
            value: 'summary',
            label: t('profile.tabs.summary'),
            content: (
              <Suspense fallback={<Skeleton className="h-40" />}>
                <AthleteSummaryTab athleteId={a.id} />
              </Suspense>
            ),
          },
          ...(can('handover.manage') !== undefined
            ? [
                {
                  value: 'handover',
                  label: t('handover.title'),
                  content: (
                    <Suspense fallback={<Skeleton className="h-64" />}>
                      <HandoverTab key={a.id} athleteId={a.id} />
                    </Suspense>
                  ),
                },
              ]
            : []),
          ...(can('goals.view') !== undefined
            ? [
                {
                  value: 'goals',
                  label: t('profile.tabs.goals'),
                  content: (
                    <Suspense fallback={<Skeleton className="h-64" />}>
                      <GoalsTab athleteId={a.id} />
                    </Suspense>
                  ),
                },
              ]
            : []),
          {
            value: 'overview',
            label: t('registry.tabs.overview'),
            content: (
              <Card>
                <CardHeader title={t('registry.tabs.overview')} />
                <CardBody>
                  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    {facts.map(([k, v]) => (
                      <div key={k}>
                        <dt className="text-xs font-medium text-ink-muted">{k}</dt>
                        <dd className="mt-0.5">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </CardBody>
              </Card>
            ),
          },
          {
            value: 'guardians',
            label: t('registry.tabs.guardians'),
            content: <GuardiansSection athlete={a} canManage={manage} />,
          },
          {
            value: 'enrolments',
            label: t('registry.tabs.enrolments'),
            content: <EnrolmentsSection athlete={a} canManage={manage} />,
          },
          {
            value: 'consent',
            label: t('registry.consent.title'),
            content: <ConsentSection athlete={a} canManage={consent} />,
          },
          ...(can('training.view') !== undefined
            ? [
                {
                  value: 'training',
                  label: t('training.summary.title'),
                  content: (
                    <Suspense fallback={<Skeleton className="h-64" />}>
                      <AthleteTrainingTab athleteId={a.id} humanId={a.humanId} />
                    </Suspense>
                  ),
                },
              ]
            : []),
          ...(can('analytics.view') !== undefined
            ? [
                {
                  value: 'performance',
                  label: t('analytics.tab'),
                  content: (
                    <Suspense fallback={<Skeleton className="h-64" />}>
                      <PerformanceTab athleteId={a.id} />
                    </Suspense>
                  ),
                },
              ]
            : []),
          ...(can('results.view') !== undefined
            ? [
                {
                  value: 'tests',
                  label: t('assessment.results.title'),
                  content: (
                    <Suspense fallback={<Skeleton className="h-64" />}>
                      <AthleteResultsTab athleteId={a.id} />
                    </Suspense>
                  ),
                },
              ]
            : []),
          ...(can('video.view') !== undefined || can('video.capture') !== undefined
            ? [
                {
                  value: 'video',
                  label: t('profile.tabs.video'),
                  content: (
                    <Suspense fallback={<Skeleton className="h-40" />}>
                      <AthleteVideosTab athleteId={a.id} />
                    </Suspense>
                  ),
                },
              ]
            : []),
          ...(can('results.view') !== undefined || can('training.view') !== undefined
            ? [
                {
                  value: 'history',
                  label: t('profile.tabs.history'),
                  content: (
                    <Suspense fallback={<Skeleton className="h-64" />}>
                      <HistoryTab athleteId={a.id} />
                    </Suspense>
                  ),
                },
              ]
            : []),
          {
            value: 'card',
            label: t('registry.tabs.card'),
            content: <IdCardSection kind="athlete" id={a.id} humanId={a.humanId} journeyUrl={a.journeyUrl ?? journeyPath(a.qrPayload)} />,
          },
        ]}
      />
    </div>
  );
}
