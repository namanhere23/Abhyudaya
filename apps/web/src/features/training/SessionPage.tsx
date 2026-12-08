import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { uuidv7 } from '@khel/core';
import { Breadcrumbs } from '../../components/ui/misc';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { SelectField } from '../registry/form';
import { PageHeader, todayIso } from '../registry/shared';
import { SessionForm } from './SessionForm';

/** `/training/sessions/new?squad=…&date=…&start=…&minutes=…`: log a session for one of your squads. */
export function NewSessionPage() {
  const { t } = useTranslation();
  const { client } = useSession();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const squadId = params.get('squad') ?? '';
  const id = useMemo(() => uuidv7(), []); // client-made id: a retried or queued save stays one session
  const squads = useQuery({
    queryKey: ['training', 'today', 'squads'],
    queryFn: () => client.training.today(),
    enabled: !squadId,
  });
  const squad = useQuery({
    queryKey: ['training', 'squad-roster', squadId],
    queryFn: () => client.training.squadRoster(squadId),
    enabled: Boolean(squadId),
  });

  const crumbs = (
    <Breadcrumbs
      items={[
        { label: t('training.sessions.title'), to: '/training' },
        { label: t('training.sessions.newTitle') },
      ]}
    />
  );
  if (!squadId)
    return (
      <div className="flex flex-col gap-5">
        {crumbs}
        <PageHeader title={t('training.sessions.newTitle')} intro={t('training.sessions.chooseSquad')} />
        {squads.isError ? (
          <ErrorState error={squads.error} onRetry={() => void squads.refetch()} />
        ) : (
          <SelectField
            className="max-w-md"
            label={t('training.sessions.squad')}
            value=""
            placeholder=""
            onChange={(v) => setParams({ ...Object.fromEntries(params), squad: v })}
            options={(squads.data?.squads ?? []).map((q) => ({
              value: q.id,
              label: `${q.name} · ${q.institutionName}`,
            }))}
          />
        )}
      </div>
    );
  if (squad.isPending) return <Skeleton className="h-96" />;
  if (squad.isError) return <ErrorState error={squad.error} onRetry={() => void squad.refetch()} />;
  const minutes = Number(params.get('minutes'));
  return (
    <div className="flex flex-col gap-5">
      {crumbs}
      <PageHeader
        title={t('training.sessions.newTitle')}
        intro={`${squad.data.name} · ${squad.data.institutionName}`}
      />
      <SessionForm
        key={`${id}:${squadId}`}
        id={id}
        squad={squad.data}
        roster={squad.data.roster}
        initial={{
          sessionDate: params.get('date') ?? todayIso(),
          startTime: params.get('start') ?? '',
          actualMinutes: minutes > 0 ? minutes : 90,
          squadRpe: 5,
          typeTags: [],
          notes: '',
          marks: {},
        }}
        canEdit={squad.data.canEdit}
        onSaved={() => navigate(`/training/sessions/${id}`, { replace: true })}
      />
    </div>
  );
}

/** `/training/sessions/:id`: edit a session and its marks, approve a late entry, see its history. */
export function SessionPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { client } = useSession();
  const session = useQuery({
    queryKey: ['training', 'session', id],
    queryFn: () => client.training.sessions.get(id),
  });
  const squadId = session.data?.squadId ?? '';
  const squad = useQuery({
    queryKey: ['training', 'squad-roster', squadId],
    queryFn: () => client.training.squadRoster(squadId),
    enabled: Boolean(squadId),
  });
  if (session.isPending || (squadId && squad.isPending)) return <Skeleton className="h-96" />;
  if (session.isError) return <ErrorState error={session.error} onRetry={() => void session.refetch()} />;
  if (squad.isError) return <ErrorState error={squad.error} onRetry={() => void squad.refetch()} />;
  const s = session.data;
  const marks = Object.fromEntries(
    s.roster.filter((r) => r.mark).map((r) => [r.id, { status: r.mark!.status, reason: r.mark!.reason }]),
  );
  const efforts = Object.fromEntries(s.roster.filter((r) => r.mark).map((r) => [r.id, r.mark!.rpe ?? null]));
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs
        items={[{ label: t('training.sessions.title'), to: '/training' }, { label: s.squadName }]}
      />
      <SessionForm
        key={`${s.id}:${s.version}`}
        id={s.id}
        squad={squad.data!}
        roster={s.roster}
        session={s}
        initial={{
          sessionDate: s.sessionDate,
          startTime: s.startTime ?? '',
          actualMinutes: s.actualMinutes,
          squadRpe: s.squadRpe,
          typeTags: s.typeTags,
          notes: s.notes ?? '',
          marks,
          efforts,
        }}
        canEdit={s.canEdit}
      />
    </div>
  );
}
