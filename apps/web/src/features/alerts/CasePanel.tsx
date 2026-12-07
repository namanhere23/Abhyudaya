import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { CaseDetail, CaseEvent } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Input } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { CaseDialog, type CaseDialogKind } from './CaseDialogs';
import { CaseStateBadge, Deadline, subjectName, useCaseActionHandlers, useCodeLabel } from './shared';

/** One case: why it was raised, the evidence, the timeline, interventions and the actions open now. */
export function CasePanel({ id }: { id: string }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({ queryKey: ['alerts', 'case', id], queryFn: () => client.alerts.cases.get(id) });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <CaseView c={q.data} key={`${q.data.id}-${q.data.version}`} t={t} />;
}

function CaseView({ c, t }: { c: CaseDetail; t: ReturnType<typeof useTranslation>['t'] }) {
  const lang = useLang();
  const { client } = useSession();
  const h = useCaseActionHandlers(c.id);
  const [dialog, setDialog] = useState<CaseDialogKind | null>(null);
  const open = c.state !== 'resolved' && c.state !== 'dismissed';
  const ack = useMutation({
    mutationFn: () => client.alerts.cases.transition(c.id, { to: 'acknowledged', version: c.version }),
    onSuccess: () => h.onSuccess(),
    onError: h.onError,
  });
  const typeName = pick(lang, c.typeName ?? c.type, c.typeNameHi);
  return (
    <article className="flex flex-col gap-4" aria-labelledby="case-title">
      <Card>
        <CardBody className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 id="case-title" className="text-lg font-semibold text-ink">
                {typeName}
              </h2>
              <p className="text-sm text-ink">
                {subjectName(c, lang)}
                {c.humanId && <span className="ms-2 text-xs text-ink-muted tabular">{c.humanId}</span>}
              </p>
              <p className="text-xs text-ink-muted">
                {[
                  t(`alerts.severity.${c.severity}`),
                  c.ownerName ? `${c.ownerName} (${t(`roles.${c.ownerRole}`)})` : t('alerts.ownerNone'),
                  c.escalationLevel > 0 ? t('alerts.escalated', { level: c.escalationLevel }) : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <CaseStateBadge state={c.state} />
              <Deadline c={c} />
            </div>
          </div>
          {open && (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('alerts.cols.state')}>
              {c.state === 'new' && (
                <Button size="sm" loading={ack.isPending} onClick={() => ack.mutate()}>
                  {t('alerts.actions.acknowledge')}
                </Button>
              )}
              <Button
                size="sm"
                variant={c.state === 'new' ? 'secondary' : 'primary'}
                onClick={() => setDialog('plan')}
              >
                {c.interventions.length ? t('alerts.actions.reopenPlan') : t('alerts.actions.plan')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setDialog('resolve')}>
                {t('alerts.actions.resolve')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setDialog('snooze')}>
                {t('alerts.actions.snooze')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setDialog('dismiss')}>
                {t('alerts.actions.dismiss')}
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title={t('alerts.why')} />
        <CardBody className="flex flex-col gap-3 text-sm">
          <p className="text-ink">{lang === 'hi' ? c.reasonHi : c.reasonEn}</p>
          {c.repeats > 0 && (
            <p className="text-xs text-ink-muted">{t('alerts.repeats', { count: c.repeats })}</p>
          )}
          <Evidence evidence={c.evidence} />
          <details>
            <summary className="cursor-pointer text-sm font-medium text-action">
              {t('alerts.definition')}
            </summary>
            <p className="mt-1 text-ink-muted">{pick(lang, c.definitionEn, c.definitionHi)}</p>
            <p className="mt-1 text-xs text-ink-muted">
              {t('alerts.ruleVersion', { version: c.ruleVersion })}
            </p>
          </details>
          {c.athleteId && (
            <Link
              className="text-sm font-medium text-action underline-offset-2 hover:underline"
              to={`/athletes/${c.athleteId}`}
            >
              {t('alerts.openProfile')}
            </Link>
          )}
        </CardBody>
      </Card>

      <Interventions c={c} />
      <Timeline events={c.events} />
      {!open && <Usefulness c={c} />}
      {dialog && (
        <CaseDialog kind={dialog} c={c} maxSnoozeDays={c.maxSnoozeDays} onClose={() => setDialog(null)} />
      )}
    </article>
  );
}

/** Evidence as a small definition list: the numbers the rule looked at. */
function Evidence({ evidence }: { evidence: Record<string, unknown> }) {
  const { t } = useTranslation();
  const entries = Object.entries(evidence).filter(
    ([k, v]) =>
      k !== 'reason' &&
      k !== 'params' &&
      (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean'),
  );
  if (!entries.length) return null;
  return (
    <section aria-label={t('alerts.evidence')}>
      <h3 className="text-xs font-medium text-ink-muted">{t('alerts.evidence')}</h3>
      <dl className="mt-1 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
        {entries.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-ink-muted">{k}</dt>
            <dd className="tabular text-ink">{String(v)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Interventions({ c }: { c: CaseDetail }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const label = useCodeLabel();
  const h = useCaseActionHandlers(c.id);
  const done = useMutation({
    mutationFn: (i: { id: string }) => client.alerts.cases.updateIntervention(i.id, { status: 'done' }),
    onSuccess: () => h.onSuccess(),
    onError: h.onError,
  });
  return (
    <Card>
      <CardHeader title={t('alerts.interventions')} />
      <CardBody className="text-sm">
        {!c.interventions.length ? (
          <p className="text-ink-muted">{t('alerts.noInterventions')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {c.interventions.map((i) => (
              <li key={i.id} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="font-medium text-ink">{label('intervention_type', i.typeCode)}</p>
                  <p className="text-xs text-ink-muted">
                    {[
                      i.ownerName,
                      i.dueOn ? t('alerts.dueOn', { date: fmtDate(i.dueOn) }) : null,
                      i.followUpOn ? t('alerts.followUpOn', { date: fmtDate(i.followUpOn) }) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {i.notes && <p className="mt-1 text-ink">{i.notes}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <Badge>{t(`alerts.interventionStatus.${i.status}`)}</Badge>
                  {i.status === 'planned' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={done.isPending && done.variables?.id === i.id}
                      onClick={() => done.mutate(i)}
                    >
                      {t('alerts.markDone')}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function Timeline({ events }: { events: CaseEvent[] }) {
  const { t } = useTranslation();
  const label = useCodeLabel();
  const text = (e: CaseEvent) => {
    const d = e.data ?? {};
    switch (e.kind) {
      case 'transition':
        return t('alerts.event.transition', { state: t(`alerts.state.${e.toState}`) });
      case 'snoozed':
        return `${t('alerts.event.snoozed', { until: fmtDate(String(d.until ?? '')) })} · ${label('snooze_reason', String(d.reasonCode ?? ''))}`;
      case 'escalated':
        return t('alerts.event.escalated', { role: t(`roles.${String(d.toRole ?? '')}`) });
      case 'intervention':
        return `${t('alerts.event.intervention')} · ${label('intervention_type', String(d.typeCode ?? ''))}`;
      default:
        return t(`alerts.event.${e.kind}`, { defaultValue: e.kind });
    }
  };
  return (
    <Card>
      <CardHeader title={t('alerts.timeline')} />
      <CardBody>
        <ol className="relative flex flex-col gap-3 border-s border-line ps-4 text-sm">
          {events.map((e) => (
            <li key={e.id}>
              <p className="text-ink">{text(e)}</p>
              <p className="text-xs text-ink-muted">
                {[fmtDateTime(e.at), e.byName ? t('alerts.by', { name: e.byName }) : null]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {e.note && <p className="mt-0.5 text-ink-muted">{e.note}</p>}
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
}

/** Usefulness rating on a closed case (FR-ALR-08): "not useful" asks why. */
function Usefulness({ c }: { c: CaseDetail }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const h = useCaseActionHandlers(c.id);
  const [notUseful, setNotUseful] = useState(false);
  const [reason, setReason] = useState('');
  const rate = useMutation({
    mutationFn: (rating: 'useful' | 'not_useful') =>
      client.alerts.cases.rate(c.id, { rating, reason: rating === 'not_useful' ? reason.trim() : undefined }),
    onSuccess: () => h.onSuccess(t('alerts.rate.thanks')),
    onError: h.onError,
  });
  return (
    <Card>
      <CardHeader title={t('alerts.rate.title')} />
      <CardBody className="flex flex-col gap-3 text-sm">
        {c.usefulness && (
          <p className="text-ink-muted">
            {t('alerts.rate.rated', {
              rating: c.usefulness === 'useful' ? t('alerts.rate.useful') : t('alerts.rate.notUseful'),
            })}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            loading={rate.isPending && rate.variables === 'useful'}
            onClick={() => rate.mutate('useful')}
          >
            {t('alerts.rate.useful')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setNotUseful(true)}>
            {t('alerts.rate.notUseful')}
          </Button>
        </div>
        {notUseful && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label={t('alerts.rate.reason')} className="min-w-60 flex-1">
              {({ id }) => (
                <Input id={id} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
              )}
            </Field>
            <Button
              size="sm"
              disabled={!reason.trim()}
              loading={rate.isPending && rate.variables === 'not_useful'}
              onClick={() => rate.mutate('not_useful')}
            >
              {t('common.submit')}
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
