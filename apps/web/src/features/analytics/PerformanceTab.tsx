import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { AthleteAnalytics, MetricSummary, TestScore } from '@khel/api-client';
import { PercentileBar } from '../../components/data/PercentileBar';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge, StatusChip } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { MetricDialog } from './MetricDialog';
import { fmt, metricIcon, TrendText } from './shared';

/** Athlete profile "Performance" tab: status, the four metrics, test percentiles with gaps, focus areas, maturity. */
export function PerformanceTab({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['analytics', 'athlete', athleteId],
    queryFn: () => client.analytics.forAthlete(athleteId),
  });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const a = q.data;
  if (!a.status && a.metrics.every((m) => m.score === null))
    return <EmptyState>{t('analytics.empty')}</EmptyState>;
  return (
    <div className="flex flex-col gap-4">
      <StatusCard a={a} />
      <section aria-labelledby="metrics-title" className="flex flex-col gap-2">
        <h2 id="metrics-title" className="text-base font-semibold text-ink">
          {t('analytics.metricsTitle')}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {a.metrics.map((m) => (
            <MetricCard key={m.code} athleteId={athleteId} m={m} />
          ))}
        </div>
      </section>
      <TestsCard tests={a.tests} />
      <div className="grid gap-4 lg:grid-cols-2">
        <FocusCard a={a} />
        <MaturityCard a={a} />
      </div>
    </div>
  );
}

function StatusCard({ a }: { a: AthleteAnalytics }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const s = a.status;
  if (!s) return null;
  return (
    <Card>
      <CardHeader
        title={t('analytics.statusTitle')}
        description={`${t('analytics.statusAsOf', { date: fmtDate(s.statusDate) })} · ${t('analytics.ruleVersion', { version: s.ruleVersion })}`}
        actions={<StatusChip status={s.status} />}
      />
      <CardBody className="flex flex-col gap-3 text-sm">
        {s.reasons.length > 0 && (
          <ul className="list-disc ps-5">
            {s.reasons.map((r) => (
              <li key={r}>{t(`analytics.reasons.${r}`, { defaultValue: r })}</li>
            ))}
          </ul>
        )}
        {s.compositeC !== null && (
          <p>
            <span className="font-semibold tabular">
              {t('analytics.composite', { c: fmt(s.compositeC, 2), se: fmt(s.compositeSe, 2) })}
            </span>
            <span className="block text-ink-muted">{t('analytics.compositeHint')}</span>
          </p>
        )}
        <ol aria-label={t('analytics.historyTitle')} className="flex flex-wrap gap-1.5">
          {a.statusHistory.map((h) => (
            <li key={h.id} title={fmtDate(h.cycleEnd)}>
              <StatusChip status={h.status} size="sm" />
            </li>
          ))}
        </ol>
        {Object.keys(s.cByTest).length > 0 && (
          <div>
            <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {t('analytics.howCalculated')}
            </Button>
            {open && (
              <div className="mt-2 flex flex-col gap-2">
                <p className="text-ink-muted">{t('analytics.explain.statusIntro')}</p>
                <table className="w-full max-w-xl text-sm">
                  <thead className="text-xs text-ink-muted">
                    <tr>
                      <th className="py-1 text-start font-medium">{t('analytics.explain.test')}</th>
                      <th className="py-1 text-end font-medium">{t('analytics.explain.z')}</th>
                      <th className="py-1 text-end font-medium">{t('analytics.explain.cTest')}</th>
                      <th className="py-1 text-end font-medium">{t('analytics.explain.rci')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(s.cByTest).map(([code, v]) => (
                      <tr key={code}>
                        <td className="py-1">{a.tests.find((x) => x.testCode === code)?.nameEn ?? code}</td>
                        <td className="py-1 text-end tabular">{`${fmt(v.z1, 2)} → ${fmt(v.z2, 2)}`}</td>
                        <td className="py-1 text-end tabular">{fmt(v.c, 2)}</td>
                        <td className="py-1 text-end tabular">{fmt(v.rci, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

export function MetricCard({ athleteId, m }: { athleteId: string; m: MetricSummary }) {
  const { t } = useTranslation();
  const lang = useLang();
  const [open, setOpen] = useState(false);
  const Icon = metricIcon(m.icon);
  const name = pick(lang, m.nameEn, m.nameHi);
  return (
    <Card className="flex flex-col gap-2 px-4 py-3" aria-label={name} data-metric={m.code}>
      <div className="flex items-center gap-2">
        <Icon aria-hidden className="size-5" style={{ color: `var(--${m.colorToken})` }} />
        <h3 className="text-sm font-semibold text-ink">{name}</h3>
        {m.provisional && (
          <span title={t('analytics.provisionalHint')}>
            <Badge>{t('analytics.provisional')}</Badge>
          </span>
        )}
      </div>
      {m.score === null ? (
        <p className="text-sm text-ink-muted">{t('analytics.noScore')}</p>
      ) : (
        <p className="flex items-baseline gap-2">
          <span className="scoreboard text-4xl">{fmt(m.score, 0)}</span>
          {m.band && <span className="text-sm text-ink">{pick(lang, m.band.en, m.band.hi)}</span>}
        </p>
      )}
      <TrendText trend={m.trend} />
      <p className="text-xs text-ink-muted">
        {m.nextLevel
          ? t('analytics.nextLevel', {
              points: fmt(m.nextLevel.points),
              level: t(`analytics.levels.${m.nextLevel.level}`, { defaultValue: m.nextLevel.level }),
            })
          : m.score !== null
            ? t('analytics.topLevel')
            : null}
      </p>
      {m.score !== null && (
        <p className="text-xs text-ink-muted">
          {t('analytics.coverage', { percent: fmt(m.coverage * 100, 0) })}
        </p>
      )}
      <Button variant="ghost" size="sm" className="mt-auto self-start" onClick={() => setOpen(true)}>
        {t('analytics.howCalculated')}
      </Button>
      {open && <MetricDialog athleteId={athleteId} metric={m} open={open} onOpenChange={setOpen} />}
    </Card>
  );
}

function gapText(x: TestScore, t: TFunction) {
  const g = x.gap;
  if (!g) return null;
  if (!g.next) return t('analytics.gapReached');
  const level = t(`analytics.levels.${g.next.level}`, { defaultValue: g.next.level });
  const gap = t('analytics.gap', {
    units: fmt(g.next.units, x.decimals),
    unit: x.unit,
    level,
    percent: fmt(g.next.percent),
  });
  const p = g.projection?.years;
  return `${gap} · ${p ? t('analytics.projection', { mid: fmt(p.mid), low: fmt(p.low), high: fmt(p.high) }) : t('analytics.projectionNone')}`;
}

function TestsCard({ tests }: { tests: TestScore[] }) {
  const { t } = useTranslation();
  const lang = useLang();
  const shown = tests.filter((x) => !x.isGrowth);
  if (!shown.length) return null;
  return (
    <Card>
      <CardHeader
        title={t('analytics.testsTitle')}
        description={`${t('analytics.testsHint')}${shown.some((x) => x.gap?.basis === 'norms') ? ` ${t('analytics.basisNorms')}` : ''}`}
      />
      <CardBody className="flex flex-col gap-4">
        {shown.map((x) => (
          <div key={x.testCode} className="flex flex-col gap-1">
            <PercentileBar
              percentile={x.percentile}
              label={pick(lang, x.nameEn, x.nameHi)}
              valueText={`${fmt(x.value, x.decimals)} ${x.unit}`}
            />
            <p className="text-xs text-ink-muted">
              {`${fmt(x.value, x.decimals)} ${x.unit} · ${fmtDate(x.measuredOn)}`}
              {x.maturityAdjustedPercentile !== null &&
                ` · ${t('analytics.maturityAdjusted', { value: fmt(x.maturityAdjustedPercentile, 0) })}`}
              {x.provisional && ` · ${t('analytics.provisional')}`}
            </p>
            <p className="text-xs text-ink">{gapText(x, t)}</p>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

export function FocusCard({ a }: { a: AthleteAnalytics }) {
  const { t } = useTranslation();
  const lang = useLang();
  const factName = (fact: string) => {
    const [kind, code] = fact.split('.');
    if (kind === 'metric') {
      const m = a.metrics.find((x) => x.code === code);
      return m ? pick(lang, m.nameEn, m.nameHi) : fact;
    }
    const x = a.tests.find((y) => y.testCode === code);
    return x ? pick(lang, x.nameEn, x.nameHi) : fact;
  };
  return (
    <Card>
      <CardHeader title={t('analytics.focusTitle')} />
      <CardBody className="text-sm">
        {a.focusAreas.length === 0 ? (
          <p className="text-ink-muted">{t('analytics.focusEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {a.focusAreas.map((f) => (
              <li key={f.code}>
                <p className="font-semibold text-ink">{pick(lang, f.focusEn, f.focusHi)}</p>
                <p className="text-xs text-ink-muted">
                  {`${t('analytics.triggeredBy')}: `}
                  {f.triggeredBy
                    .map((x) =>
                      t('analytics.fact', {
                        name: factName(x.fact),
                        actual: typeof x.actual === 'number' ? fmt(x.actual) : String(x.actual),
                        op: x.op,
                        threshold: String(x.threshold),
                      }),
                    )
                    .join('; ')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function MaturityCard({ a }: { a: AthleteAnalytics }) {
  const { t } = useTranslation();
  const m = a.maturity;
  return (
    <Card>
      <CardHeader title={t('analytics.maturityTitle')} />
      <CardBody className="flex flex-col gap-2 text-sm">
        {m ? (
          <>
            <p className="font-semibold text-ink">{t(`analytics.maturity.${m.category}`)}</p>
            <p>
              {t('analytics.maturity.offset', { years: fmt(m.offsetYears, 2), error: fmt(m.errorYears) })}
            </p>
            <p className="text-xs text-ink-muted">{`${t(`analytics.maturity.method.${m.method}`)} · ${fmtDate(m.measuredOn)}`}</p>
            <p className="text-xs text-ink-muted">
              {t('analytics.maturity.caution', { error: fmt(m.errorYears) })}
            </p>
          </>
        ) : (
          <p className="text-ink-muted">{t('analytics.maturity.none')}</p>
        )}
        <p>
          {t('analytics.relativeAge', { quarter: a.relativeAge.quarter, cutoff: a.relativeAge.cutoff })}
          <span className="block text-xs text-ink-muted">{t('analytics.relativeAgeHint')}</span>
        </p>
      </CardBody>
    </Card>
  );
}
