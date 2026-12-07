import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import type { TalentEvidence } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';
import { ComponentList, ContextLine, FlagBadges, fmt1, SignalRange } from './shared';
import { NominateDialog, ReviewDialog } from './TalentDialogs';

/** The evidence behind an athlete's talent signal, with nomination and review (FR-TAL-01..03). */
export function TalentAthletePage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { id = '' } = useParams();
  const { client, can } = useSession();
  const [dialog, setDialog] = useState<'nominate' | 'review' | null>(null);
  const q = useQuery({ queryKey: ['talent', 'evidence', id], queryFn: () => client.talent.evidence(id) });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const e = q.data;
  const name = pick(lang, e.athlete.nameEn, e.athlete.nameHi);
  const openNomination = e.nominations.some((n) => n.status !== 'acknowledged');
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={name}
        intro={[
          e.athlete.humanId,
          `${e.athlete.age} · ${t(`sex.${e.athlete.sex}`, { defaultValue: e.athlete.sex })}`,
          e.athlete.sportName ? pick(lang, e.athlete.sportName, e.athlete.sportNameHi) : null,
          e.athlete.institutionName,
          e.athlete.districtName,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              to={`/athletes/${e.athlete.id}`}
              className="self-center text-sm font-medium text-action underline-offset-2 hover:underline"
            >
              {t('common.profile')}
            </Link>
            {can('talent.nominate') !== undefined && (
              <Button variant="secondary" disabled={openNomination} onClick={() => setDialog('nominate')}>
                {openNomination ? t('talent.nominate.already') : t('talent.nominate.button')}
              </Button>
            )}
            {can('talent.review') !== undefined && (
              <Button onClick={() => setDialog('review')}>{t('talent.review.button')}</Button>
            )}
          </div>
        }
      />
      <p className="text-sm text-ink-muted" role="note">
        {t('talent.screeningAid')}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <SignalCard e={e} />
        <TestsCard e={e} />
        <CompetitionsCard e={e} />
        <ReviewTrail e={e} />
      </div>
      {dialog === 'nominate' && (
        <NominateDialog athleteId={e.athlete.id} name={name} onClose={() => setDialog(null)} />
      )}
      {dialog === 'review' && (
        <ReviewDialog athleteId={e.athlete.id} name={name} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function SignalCard({ e }: { e: TalentEvidence }) {
  const { t } = useTranslation();
  const l = e.latest;
  const w = e.weights as Record<string, number | undefined>;
  return (
    <Card>
      <CardHeader title={t('talent.evidence.signal')} description={l ? fmtDate(l.computedOn) : undefined} />
      <CardBody className="flex flex-col gap-3 text-sm">
        {!l ? (
          <p className="text-ink-muted">{t('talent.evidence.noSignal')}</p>
        ) : (
          <>
            <SignalRange signal={l.signal} lower={l.lower} upper={l.upper} />
            <FlagBadges flags={l.flags} />
            <ComponentList components={l.components} />
            <p className="text-xs text-ink-muted">
              {t('talent.evidence.weights', {
                performance: w.performance ?? 0,
                progress: w.progress ?? 0,
                competition: w.competition ?? 0,
              })}
            </p>
            <ContextLine
              quarter={l.relativeAgeQuarter}
              maturity={l.maturityCategory}
              trainingAge={l.trainingAgeYears}
            />
            {e.progressCycles.length > 0 && (
              <p className="text-xs text-ink-muted">
                {`${t('talent.evidence.progressCycles')}: ${e.progressCycles.map((c) => fmt1(c)).join(', ')}`}
              </p>
            )}
            {e.history.length > 1 && (
              <div>
                <h3 className="text-xs font-semibold text-ink">{t('talent.evidence.history')}</h3>
                <ol className="mt-1 flex flex-col gap-0.5 text-xs text-ink-muted tabular">
                  {e.history.map((h) => (
                    <li key={`${h.computedOn}-${h.signal}`}>
                      {`${fmtDate(h.computedOn)}: ${t('talent.signalRange', { signal: fmt1(h.signal), lower: fmt1(h.lower), upper: fmt1(h.upper) })}`}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}

function TestsCard({ e }: { e: TalentEvidence }) {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <Card>
      <CardHeader title={t('talent.evidence.tests')} />
      <CardBody className="text-sm">
        {!e.tests.length ? (
          <EmptyState>{t('talent.evidence.none')}</EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {e.tests.map((x) => (
              <li
                key={x.testCode}
                className="flex flex-wrap items-baseline justify-between gap-2 py-2"
                data-test={x.testCode}
              >
                <span>
                  <span className="font-medium text-ink">{pick(lang, x.nameEn, x.nameHi)}</span>
                  <span className="block text-xs text-ink-muted">
                    {`${fmt1(x.value)} ${x.unit} · ${fmtDate(x.measuredOn)}`}
                  </span>
                </span>
                <span className="flex items-center gap-2 tabular">
                  {x.percentile !== null && <span>{`P${Math.round(x.percentile)}`}</span>}
                  {x.counted ? (
                    <Badge>{t('talent.evidence.counted')}</Badge>
                  ) : (
                    <span className="text-xs font-semibold text-ink">{t('talent.evidence.notCounted')}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function CompetitionsCard({ e }: { e: TalentEvidence }) {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader title={t('talent.evidence.competitions')} />
      <CardBody className="text-sm">
        {!e.competitions.length ? (
          <EmptyState>{t('talent.evidence.none')}</EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {e.competitions.map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span>
                  <span className="font-medium text-ink">{c.competitionName}</span>
                  <span className="block text-xs text-ink-muted">{`${c.eventName} · ${fmtDate(c.startOn)}`}</span>
                </span>
                <span className="flex items-center gap-2 text-xs tabular">
                  {c.percentile !== null && <span className="text-sm">{`P${Math.round(c.percentile)}`}</span>}
                  <Badge>
                    {t(`competition.verificationState.${c.verification}`, { defaultValue: c.verification })}
                  </Badge>
                  <span className="text-ink-muted">{t('talent.evidence.weight', { weight: c.weight })}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function ReviewTrail({ e }: { e: TalentEvidence }) {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader title={t('talent.evidence.nominations')} />
      <CardBody className="flex flex-col gap-3 text-sm">
        {!e.nominations.length && !e.actions.length && (
          <p className="text-ink-muted">{t('talent.evidence.none')}</p>
        )}
        <ul className="flex flex-col gap-2">
          {e.nominations.map((n) => (
            <li key={n.id}>
              <span className="flex flex-wrap items-center gap-2">
                <Badge tone={n.status === 'acknowledged' ? 'neutral' : 'action'}>
                  {t(`talent.nominations.status.${n.status}`)}
                </Badge>
                <span className="text-xs text-ink-muted">
                  {`${t('talent.nominations.by', { name: n.byName ?? '—' })} · ${fmtDate(n.createdAt)}`}
                </span>
              </span>
              <span className="block text-ink">{n.reason}</span>
            </li>
          ))}
        </ul>
        {e.actions.length > 0 && (
          <>
            <h3 className="text-xs font-semibold text-ink">{t('talent.evidence.actions')}</h3>
            <ul className="flex flex-col gap-2">
              {e.actions.map((a) => (
                <li key={a.id}>
                  <span className="font-medium text-ink">{t(`talent.action.${a.action}`)}</span>
                  <span className="text-xs text-ink-muted">{` · ${a.byName ?? '—'} · ${fmtDate(a.createdAt)}`}</span>
                  <span className="block text-ink">{a.reason}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardBody>
    </Card>
  );
}
