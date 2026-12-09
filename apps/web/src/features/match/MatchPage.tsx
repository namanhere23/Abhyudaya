import { useCallback, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import type { MatchDetail } from '@khel/api-client';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/overlays';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { CourtHeatmap, HeatmapLegend } from './CourtHeatmap';
import { RallyChart, ShotMixChart } from './MatchCharts';
import { MatchInsights } from './MatchInsights';
import { MatchPlayers } from './MatchPlayers';
import { courtName, fmtClock, fmtMetres, matchError, MatchStatusBadge, useMatchSetup } from './shared';

/** One analysed match (P25): what was measured, for the maker to check, name and confirm. */
export function MatchPage() {
  const { id = '' } = useParams();
  const { client } = useSession();
  const q = useQuery({ queryKey: ['match', 'detail', id], queryFn: () => client.match.get(id) });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <MatchView detail={q.data} />;
}

function MatchView({ detail }: { detail: MatchDetail }) {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { client } = useSession();
  const setup = useMatchSetup();
  const [deleting, setDeleting] = useState(false);
  const a = detail.analysis;
  const name = useCallback(
    (key: string) => {
      const athlete = detail.participants.find((p) => p.playerKey === key)?.athlete;
      return athlete ? pick(lang, athlete.name, athlete.nameHi) : key;
    },
    [detail.participants, lang],
  );
  const confirm = useMutation({
    mutationFn: () => client.match.confirm(detail.id),
    onSuccess: async (d) => {
      qc.setQueryData(['match', 'detail', d.id], d);
      await qc.invalidateQueries({ queryKey: ['match', 'list'] });
    },
  });
  const remove = useMutation({
    mutationFn: () => client.match.remove(detail.id),
    onSuccess: async () => {
      qc.removeQueries({ queryKey: ['match', 'detail', detail.id] });
      await qc.invalidateQueries({ queryKey: ['match', 'list'] });
      void navigate('/match-analysis');
    },
  });
  const heatMax = Math.max(0, ...a.players.flatMap((p) => p.movement.heatmap.seconds));
  const rallyTiles: [string, string][] =
    a.court.projectile === 'none'
      ? []
      : [
          [t('match.kpi.rallies'), fmtNumber(a.summary.rallies)],
          [t('match.kpi.avgRally'), t('match.kpi.shots', { shots: fmtNumber(a.summary.avgRallyShots, 1) })],
          [t('match.kpi.longest'), t('match.kpi.shots', { shots: fmtNumber(a.summary.longestRallyShots) })],
        ];
  const tiles: [string, string][] = [
    ...rallyTiles,
    [t('match.kpi.distance'), t('match.kpi.metres', { value: fmtMetres(a.summary.totalDistanceM) })],
    ...(a.ball
      ? ([
          [t('match.kpi.ballTracked'), `${fmtNumber(a.ball.trackedPct)}%`],
          [
            t('match.kpi.topSpeed'),
            a.ball.maxSpeedKmh === null ? '—' : t('match.kpi.kmh', { value: fmtNumber(a.ball.maxSpeedKmh) }),
          ],
        ] as [string, string][])
      : []),
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={detail.title}
        intro={[
          courtName(lang, detail.court, detail.courtCode),
          detail.recordedOn ? fmtDate(detail.recordedOn) : null,
          fmtClock(a.durationS),
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            <MatchStatusBadge status={detail.status} />
            {detail.mine && detail.status === 'draft' && (
              <Button loading={confirm.isPending} onClick={() => confirm.mutate()}>
                {t('match.confirm')}
              </Button>
            )}
            {detail.mine && (
              <Button variant="danger" onClick={() => setDeleting(true)}>
                {t('match.delete')}
              </Button>
            )}
          </>
        }
      />
      {detail.status === 'draft' && detail.mine && (
        <p className="rounded-md border border-line bg-sunken px-4 py-3 text-sm">{t('match.draftNote')}</p>
      )}
      {setup.data?.pilot && <p className="text-sm text-ink-muted">{t('match.pilotNote')}</p>}
      {confirm.isError && (
        <p role="alert" className="text-sm text-danger">
          {matchError(t, confirm.error)}
        </p>
      )}
      {a.warnings.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-ink-muted" aria-label={t('match.warningsLabel')}>
          {a.warnings.map((w) => (
            <li key={w}>{t(`match.warning.${w}`)}</li>
          ))}
        </ul>
      )}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-[var(--radius-card)] border border-line bg-surface px-4 py-3">
            <dt className="text-xs text-ink-muted">{label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular">{value}</dd>
          </div>
        ))}
      </dl>
      <MatchPlayers key={`${detail.id}-${detail.status}`} detail={detail} name={name} />
      <Card>
        <CardHeader
          title={t('match.heatmap.title')}
          description={t('match.heatmap.description')}
          actions={<HeatmapLegend max={heatMax} />}
        />
        <CardBody className="flex flex-wrap justify-center gap-4 sm:gap-6">
          {a.players.map((p) => (
            <figure key={p.key} className="flex w-32 flex-col gap-1.5 sm:w-44 lg:w-52">
              <figcaption className="truncate text-sm font-medium">{name(p.key)}</figcaption>
              <CourtHeatmap
                heatmap={p.movement.heatmap}
                court={a.court}
                lines={detail.court?.lines ?? null}
                max={heatMax}
                label={t('match.heatmap.label', {
                  player: name(p.key),
                  coverage: fmtNumber(p.movement.coveragePct),
                  half: t(`match.half.${p.movement.half}`),
                })}
              />
            </figure>
          ))}
        </CardBody>
      </Card>
      {a.rallies.length > 0 && <RallyChart analysis={a} />}
      <ShotMixChart analysis={a} name={name} />
      <Card>
        <CardHeader title={t('match.findings.title')} description={t('match.findings.description')} />
        <CardBody>
          {detail.findings.length ? (
            <ul className="flex list-disc flex-col gap-1 ps-5 text-sm">
              {detail.findings.map((f, i) => (
                <li key={i}>
                  {t(`match.finding.${f.code}`, {
                    player: f.player ? name(f.player) : '',
                    value: f.value === undefined ? '' : fmtNumber(f.value, f.value % 1 ? 1 : 0),
                  })}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">{t('match.findings.none')}</p>
          )}
        </CardBody>
      </Card>
      {setup.data?.insights && <MatchInsights id={detail.id} name={name} />}
      <p className="text-xs text-ink-muted">
        {t('match.footer', {
          model: detail.modelVersion,
          rms: fmtNumber(a.calibration.rmsPx, 1),
          date: fmtDate(detail.retentionUntil),
        })}
      </p>
      <Dialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t('match.deleteTitle')}
        description={t('match.deleteBody')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
              {t('match.delete')}
            </Button>
          </>
        }
      >
        {remove.isError && (
          <p role="alert" className="text-sm text-danger">
            {matchError(t, remove.error)}
          </p>
        )}
      </Dialog>
    </div>
  );
}
