import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Chart } from '../../components/charts/Chart';
import { meanFunnelSpec } from '../../components/charts/presets';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextField } from '../registry/form';
import { PageHeader, pick, problemFields, todayIso, useLang, useLookups } from '../registry/shared';
import { funnelLabels } from './ReviewTab';
import { CategoryBadge, Methodology } from './shared';

/**
 * Coaches in scope on a funnel plot against expected progress (FR-COA-05). There is no league table: the
 * coaches are listed by name, and the chart's table orders them by number of athletes.
 */
export function CoachFunnelPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const lookups = useLookups();
  const [sportId, setSportId] = useState('');
  const [opening, setOpening] = useState(false);
  const q = useQuery({
    queryKey: ['coaching', 'funnel', sportId],
    queryFn: () => client.coaching.funnel({ sportId: sportId || undefined }),
  });
  const manager = can('coach_dev.manage') !== undefined;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('coaching.title')}
        actions={
          manager && (
            <Button variant="secondary" onClick={() => setOpening(true)}>
              {t('coaching.feedback.open')}
            </Button>
          )
        }
      />
      <Methodology />
      <div className="flex flex-wrap items-end gap-3" role="group" aria-label={t('common.filters')}>
        <SelectField
          label={t('coaching.funnel.sport')}
          value={sportId}
          onChange={setSportId}
          placeholder={t('coaching.funnel.allSports')}
          options={(lookups.data?.sports ?? []).map((s) => ({
            value: s.id,
            label: pick(lang, s.name, s.nameHi),
          }))}
        />
      </div>
      {q.isPending ? (
        <Skeleton className="h-80" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          {q.data.points.length && q.data.limits.length ? (
            <Chart
              title={t('coaching.funnel.title')}
              definition={t('coaching.funnel.definition')}
              dataAsOf={q.data.periodEnd ?? undefined}
              exportName="coach-funnel"
              height={360}
              build={(palette) =>
                meanFunnelSpec(
                  {
                    points: q.data.points.map((p) => ({
                      name: `${pick(lang, p.nameEn, p.nameHi)} (${pick(lang, p.sportName ?? '—', p.sportNameHi)})`,
                      n: p.n,
                      y: p.y,
                    })),
                    limits: q.data.limits,
                    labels: funnelLabels(t),
                  },
                  palette,
                )
              }
            />
          ) : (
            <EmptyState>{t('coaching.funnel.empty')}</EmptyState>
          )}
          {q.data.counts.insufficient > 0 && (
            <p className="text-sm text-ink-muted">
              {t('coaching.funnel.insufficient', { count: q.data.counts.insufficient })}
            </p>
          )}
          {q.data.points.length > 0 && (
            <Card>
              <CardHeader title={t('coaching.funnel.coach')} />
              <CardBody>
                <ul className="flex flex-col gap-2 text-sm">
                  {[...q.data.points]
                    .sort((a, b) => a.nameEn.localeCompare(b.nameEn))
                    .map((p) => (
                      <li
                        key={`${p.coachId}:${p.sportId}`}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2"
                      >
                        <Link className="font-medium underline" to={`/coaches/${p.coachId}/development`}>
                          {pick(lang, p.nameEn, p.nameHi)}
                        </Link>
                        <span className="flex items-center gap-2 text-ink-muted">
                          {pick(lang, p.sportName ?? '—', p.sportNameHi)}
                          <CategoryBadge category={p.category} />
                        </span>
                      </li>
                    ))}
                </ul>
              </CardBody>
            </Card>
          )}
        </>
      )}
      {manager && <OverdueActions />}
      {opening && <OpenSurveyDialog onClose={() => setOpening(false)} />}
    </div>
  );
}

function OverdueActions() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({ queryKey: ['coaching', 'overdue'], queryFn: () => client.coaching.plans.overdue() });
  return (
    <Card>
      <CardHeader title={t('coaching.plans.overdueTitle')} />
      <CardBody>
        {q.isPending ? (
          <Skeleton className="h-24" />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : !q.data.length ? (
          <p className="text-sm text-ink-muted">{t('coaching.plans.overdueEmpty')}</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {q.data.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 border-b border-line pb-2">
                <span>
                  <Link className="font-medium underline" to={`/coaches/${a.coachId}/development`}>
                    {pick(lang, a.coachNameEn, a.coachNameHi)}
                  </Link>
                  {' · '}
                  {t(`coaching.plans.actionType.${a.type}`)}: {a.description}
                </span>
                <span className="font-semibold text-danger tabular">
                  {t('coaching.plans.due', { date: fmtDate(a.dueOn) })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function OpenSurveyDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const toast = useToast();
  const [term, setTerm] = useState('');
  const [opensOn, setOpensOn] = useState(todayIso());
  const [closesOn, setClosesOn] = useState('');
  const save = useMutation({
    mutationFn: () => client.coaching.surveys.open({ term: term.trim(), opensOn, closesOn }),
    onSuccess: (r) => {
      toast({ tone: 'success', message: t('coaching.feedback.opened', r) });
      onClose();
    },
  });
  const errors = save.isError ? problemFields(save.error) : {};
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('coaching.feedback.openTitle')}
      description={t('coaching.survey.intro')}
      footer={
        <Button
          loading={save.isPending}
          disabled={!term.trim() || !opensOn || !closesOn}
          onClick={() => save.mutate()}
        >
          {t('coaching.feedback.open')}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <TextField
          label={t('coaching.feedback.termLabel')}
          hint={t('coaching.feedback.termHint')}
          value={term}
          onChange={setTerm}
          error={errors.term}
        />
        <TextField
          type="date"
          label={t('coaching.feedback.opensOn')}
          value={opensOn}
          onChange={setOpensOn}
          error={errors.opensOn}
        />
        <TextField
          type="date"
          label={t('coaching.feedback.closesOn')}
          value={closesOn}
          onChange={setClosesOn}
          error={errors.closesOn}
        />
        {save.isError && !Object.keys(errors).length && (
          <p className="text-sm text-danger">{save.error.message}</p>
        )}
      </div>
    </Dialog>
  );
}
