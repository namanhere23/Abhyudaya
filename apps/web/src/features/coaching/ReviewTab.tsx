import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { CoachReview, ReviewPeriod } from '@khel/api-client';
import { Chart } from '../../components/charts/Chart';
import { lineSpec, meanFunnelSpec } from '../../components/charts/presets';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextAreaField } from '../registry/form';
import { pick, problemFields, useLang } from '../registry/shared';
import { fmtPct, fmtSigned, Figures, Methodology } from './shared';

const round1 = (v: number | null) => (v === null ? '—' : (Math.round(v * 10) / 10).toLocaleString('en-IN'));

/** The periodic review (FR-COA-02, 03, 05): summary and index with ranges, context, notes and history. */
export function ReviewTab({ coachId }: { coachId: string }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['coaching', 'review', coachId],
    queryFn: () => client.coaching.review(coachId),
  });
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const r = q.data;
  const latest = r.periods[0]?.periodEnd;
  const current = r.periods.filter((p) => p.periodEnd === latest);
  return (
    <div className="flex flex-col gap-4">
      <Methodology />
      {!current.length ? (
        <EmptyState>{t(r.own ? 'coaching.review.empty' : 'coaching.review.emptyOfficial')}</EmptyState>
      ) : (
        <>
          <h2 className="text-lg font-semibold">{t('coaching.review.period', { date: fmtDate(latest) })}</h2>
          {r.own && <ShareNotice coachId={coachId} periods={current} />}
          <div className="grid gap-4 lg:grid-cols-2">
            {current.map((p) => (
              <PeriodCard key={`${p.periodEnd}:${p.sportId}`} p={p} />
            ))}
          </div>
        </>
      )}
      {r.own && <PositionChart coachId={coachId} />}
      <HistoryCharts coachId={coachId} />
      <NotesCard review={r} coachId={coachId} />
    </div>
  );
}

function PeriodCard({ p }: { p: ReviewPeriod }) {
  const { t } = useTranslation();
  const lang = useLang();
  const c = p.context;
  return (
    <Card data-period={p.periodEnd}>
      <CardHeader
        title={pick(lang, p.sportName ?? '—', p.sportNameHi)}
        description={t('coaching.review.athletesWithProgress', { n: p.nAthletes })}
      />
      <CardBody className="flex flex-col gap-4">
        {!p.shown || !p.descriptive || !p.index ? (
          <ul className="flex flex-col gap-1 text-sm text-ink-muted">
            {p.insufficientReasons.map((reason) => (
              <li key={reason}>{t(`coaching.review.hidden.${reason}`)}</li>
            ))}
          </ul>
        ) : (
          <>
            <Figures label={t('coaching.review.summary')} f={p.descriptive} />
            <Figures label={t('coaching.review.index')} f={p.index} probability />
          </>
        )}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <Fact k={t('coaching.review.retention')} v={fmtPct(p.retention)} />
          <Fact k={t('coaching.review.attendance')} v={fmtPct(p.attendance)} />
          <Fact
            k={t('coaching.review.exposure')}
            v={t('coaching.review.months', { n: round1(p.exposureMonths) })}
          />
          <Fact k={t('coaching.review.context.athletes')} v={String(c.athletes)} />
          <Fact k={t('coaching.review.context.baseline')} v={fmtSigned(c.baselineMean)} />
          <Fact k={t('coaching.review.context.belowAverage')} v={fmtPct(c.shareBelowAverage)} />
          <Fact
            k={t('coaching.review.context.age')}
            v={
              c.ageMean === null
                ? '—'
                : t('coaching.review.context.ageRange', {
                    min: round1(c.ageMin),
                    max: round1(c.ageMax),
                    mean: round1(c.ageMean),
                  })
            }
          />
          <Fact k={t('coaching.review.context.facility')} v={round1(c.facilityIndex)} />
          <Fact k={t('coaching.review.context.groupSize')} v={round1(c.groupSize)} />
        </dl>
        <p className="text-xs text-ink-muted">
          {t('coaching.review.context.window', { from: fmtDate(c.windowStart), to: fmtDate(p.periodEnd) })} ·{' '}
          {p.modelVersion}
        </p>
      </CardBody>
    </Card>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-xs text-ink-muted">{k}</dt>
      <dd className="tabular">{v}</dd>
    </div>
  );
}

/** Before sharing, only the coach sees the review; they may add notes, then share early or wait. */
function ShareNotice({ coachId, periods }: { coachId: string; periods: ReviewPeriod[] }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const p = periods[0]!;
  const share = useMutation({
    mutationFn: () => client.coaching.share(coachId, p.periodEnd),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('coaching.review.sharedToast') });
      await qc.invalidateQueries({ queryKey: ['coaching', 'review', coachId] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  if (periods.every((x) => x.shared))
    return (
      <p className="text-sm text-ink-muted">
        {t('coaching.review.shared', { date: fmtDateTime(p.sharedAt) })}
      </p>
    );
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-line bg-sunken px-4 py-3">
      <p className="text-sm">{t('coaching.review.notesWindow', { date: fmtDateTime(p.sharedAt) })}</p>
      <Button size="sm" variant="secondary" loading={share.isPending} onClick={() => share.mutate()}>
        {t('coaching.review.shareNow')}
      </Button>
    </div>
  );
}

/** The coach's own point among anonymous others, against the control limits (FR-COA-05). */
function PositionChart({ coachId }: { coachId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['coaching', 'position', coachId],
    queryFn: () => client.coaching.position(coachId),
  });
  if (q.isPending) return <Skeleton className="h-72" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const own = q.data.own.filter((o) => o.y !== null);
  if (!own.length || !q.data.limits.length)
    return (
      <Card>
        <CardHeader title={t('coaching.position.title')} />
        <CardBody>
          <p className="text-sm text-ink-muted">{t('coaching.position.empty')}</p>
        </CardBody>
      </Card>
    );
  const points = [
    ...q.data.others.map((o) => ({ name: t('coaching.position.others'), n: o.n, y: o.y })),
    ...own.map((o) => ({
      name: `${t('coaching.position.own')} (${pick(lang, o.sportName ?? '—', o.sportNameHi)})`,
      n: o.n,
      y: o.y!,
      highlight: true,
    })),
  ];
  return (
    <Chart
      title={t('coaching.position.title')}
      subtitle={t('coaching.position.subtitle')}
      definition={t('coaching.funnel.definition')}
      dataAsOf={q.data.periodEnd ?? undefined}
      exportName="coach-position"
      build={(palette) => meanFunnelSpec({ points, limits: q.data.limits, labels: funnelLabels(t) }, palette)}
    />
  );
}

export function funnelLabels(t: TFunction) {
  return {
    unit: t('coaching.funnel.coach'),
    n: t('coaching.position.n'),
    value: t('coaching.position.value'),
    target: t('coaching.position.target'),
    limit: (level: number) => t('coaching.position.limit', { level: Math.round(level * 100) }),
    position: t('coaching.position.position'),
    above: t('coaching.position.above'),
    within: t('coaching.position.within'),
    below: t('coaching.position.below'),
    own: t('coaching.position.own'),
  };
}

function HistoryCharts({ coachId }: { coachId: string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['coaching', 'history', coachId],
    queryFn: () => client.coaching.history(coachId),
  });
  if (q.isPending) return <Skeleton className="h-72" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const { index, metrics } = q.data;
  const periods = [...new Set(index.map((i) => i.periodEnd))].sort();
  const sports = [...new Map(index.map((i) => [i.sportId, i])).values()];
  const shown = index.some((i) => i.estimate !== null) && periods.length > 1;
  const indexSeries = sports.flatMap((s) => {
    const rows = periods.map((p) => index.find((i) => i.periodEnd === p && i.sportId === s.sportId));
    const name =
      sports.length > 1 ? pick(lang, s.sportName ?? '—', s.sportNameHi) : t('coaching.history.indexSeries');
    const est = { name, values: rows.map((r) => r?.estimate ?? null) };
    // With one sport the 80% range is drawn too, so the index is never read as a point alone.
    return sports.length > 1
      ? [est]
      : [
          est,
          { name: t('coaching.history.lower'), values: rows.map((r) => r?.lower ?? null) },
          { name: t('coaching.history.upper'), values: rows.map((r) => r?.upper ?? null) },
        ];
  });
  const dates = [...new Set(metrics.map((m) => m.asOf))].sort();
  const codes = [...new Map(metrics.map((m) => [m.code, m])).values()];
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {shown ? (
        <Chart
          title={t('coaching.history.index')}
          exportName="coach-index-history"
          build={(palette) =>
            lineSpec(
              {
                categories: periods.map((p) => fmtDate(p)),
                series: indexSeries,
                labels: { category: t('coaching.history.period') },
              },
              palette,
            )
          }
        />
      ) : (
        <Card>
          <CardHeader title={t('coaching.history.index')} />
          <CardBody>
            <p className="text-sm text-ink-muted">{t('coaching.history.empty')}</p>
          </CardBody>
        </Card>
      )}
      {dates.length > 1 && (
        <Chart
          title={t('coaching.history.metrics')}
          exportName="coach-athlete-metrics"
          build={(palette) =>
            lineSpec(
              {
                categories: dates.map((d) => fmtDate(d)),
                series: codes.map((c) => ({
                  name: pick(lang, c.nameEn, c.nameHi),
                  values: dates.map(
                    (d) => metrics.find((m) => m.code === c.code && m.asOf === d)?.mean ?? null,
                  ),
                })),
                labels: { category: t('coaching.history.date') },
              },
              palette,
            )
          }
        />
      )}
    </div>
  );
}

/** Context notes: the coach adds them; officials read them beside the numbers (FR-COA-03). */
function NotesCard({ review, coachId }: { review: CoachReview; coachId: string }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState('');
  const [period, setPeriod] = useState('');
  const periods = [...new Set(review.periods.map((p) => p.periodEnd))];
  const add = useMutation({
    mutationFn: () => client.coaching.addNote(coachId, { text: text.trim(), periodEnd: period || undefined }),
    onSuccess: async () => {
      setText('');
      toast({ tone: 'success', message: t('coaching.notes.saved') });
      await qc.invalidateQueries({ queryKey: ['coaching', 'review', coachId] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const errors = add.isError ? problemFields(add.error) : {};
  return (
    <Card>
      <CardHeader title={t('coaching.notes.title')} />
      <CardBody className="flex flex-col gap-4">
        {review.notes.length ? (
          <ul className="flex flex-col gap-3">
            {review.notes.map((n) => (
              <li key={n.id} className="border-b border-line pb-2 text-sm">
                <p>{n.text}</p>
                <p className="mt-1 text-xs text-ink-muted">
                  {fmtDateTime(n.createdAt)}
                  {n.periodEnd && ` · ${t('coaching.notes.forPeriod', { date: fmtDate(n.periodEnd) })}`}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">{t('coaching.notes.empty')}</p>
        )}
        {review.own && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate();
            }}
          >
            <TextAreaField
              label={t('coaching.notes.label')}
              hint={t('coaching.notes.hint')}
              value={text}
              onChange={setText}
              maxLength={2000}
              error={errors.text}
            />
            <SelectField
              label={t('coaching.notes.period')}
              value={period}
              onChange={setPeriod}
              placeholder={t('coaching.notes.general')}
              options={periods.map((p) => ({ value: p, label: fmtDate(p) }))}
            />
            <div>
              <Button type="submit" size="sm" disabled={text.trim().length < 3} loading={add.isPending}>
                {t('coaching.notes.add')}
              </Button>
            </div>
          </form>
        )}
      </CardBody>
    </Card>
  );
}
