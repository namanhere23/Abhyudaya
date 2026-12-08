import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Breadcrumbs } from '../../components/ui/misc';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextField } from './form';
import { ConsentBadge, pick, problemFields, todayIso, useLang } from './shared';

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/** Squad: timetable, current and past coaches (effective-dated), athletes with consent at a glance. */
export function SquadPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const [assigning, setAssigning] = useState(false);
  const [ending, setEnding] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['registry', 'squad', id], queryFn: () => client.registry.squads.get(id) });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const sq = q.data;
  const manage = can('coaches.manage') !== undefined;
  const refresh = () => qc.invalidateQueries({ queryKey: ['registry', 'squad', id] });
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs
        items={[{ label: sq.institutionName, to: `/institutions/${sq.institutionId}` }, { label: sq.name }]}
      />
      <header>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{sq.name}</h1>
        <p className="mt-1 text-ink-muted">
          {pick(lang, sq.sportName, sq.sportNameHi)}
          {sq.ageBand && ` · ${sq.ageBand}`}
          {sq.timetable.length > 0 &&
            ` · ${sq.timetable.map((s) => `${t(`registry.weekday.${WEEKDAY_KEYS[s.weekday]}`)} ${s.start} (${s.minutes}′)`).join(', ')}`}
        </p>
      </header>
      <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
        <Card>
          <CardHeader
            title={t('registry.squads.coaches')}
            actions={
              manage && (
                <Button size="sm" variant="secondary" onClick={() => setAssigning(true)}>
                  {t('registry.squads.assign')}
                </Button>
              )
            }
          />
          <CardBody>
            <ul className="flex flex-col gap-2 text-sm">
              {sq.assignments.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2"
                >
                  <span>
                    <Link className="font-medium underline" to={`/coaches/${a.coachId}`}>
                      {pick(lang, a.coachName, a.coachNameHi)}
                    </Link>{' '}
                    <Badge tone={a.current ? 'action' : 'neutral'}>
                      {t(`registry.squads.role.${a.role}`)}
                    </Badge>
                  </span>
                  <span className="flex items-center gap-2 text-ink-muted tabular">
                    {fmtDate(a.validFrom)} –{' '}
                    {a.validTo ? fmtDate(a.validTo) : t('registry.enrolment.present')}
                    {manage && a.current && !a.validTo && (
                      <Button size="sm" variant="ghost" onClick={() => setEnding(a.id)}>
                        {t('registry.squads.end')}
                      </Button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
        <Card>
          <CardHeader
            title={t('nav.athletes')}
            description={t('registry.athleteCount', { count: sq.athletes.length })}
          />
          <CardBody>
            <ul className="divide-y divide-line">
              {sq.athletes.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                  <Link className="font-medium underline" to={`/athletes/${a.id}`}>
                    {pick(lang, a.nameEn, a.nameHi)}
                  </Link>
                  <ConsentBadge status={a.consentStatus} />
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
      {assigning && (
        <AssignDialog
          squadId={sq.id}
          institutionId={sq.institutionId}
          onClose={() => setAssigning(false)}
          onDone={refresh}
        />
      )}
      {ending && (
        <EndDialog squadId={sq.id} assignmentId={ending} onClose={() => setEnding(null)} onDone={refresh} />
      )}
    </div>
  );
}

function AssignDialog({
  squadId,
  institutionId,
  onClose,
  onDone,
}: {
  squadId: string;
  institutionId: string;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const coaches = useQuery({
    queryKey: ['registry', 'coaches', 'inst', institutionId],
    queryFn: () => client.registry.coaches.list({ institutionId, limit: 200 }),
  });
  const [a, setA] = useState({ coachId: '', role: 'head' as 'head' | 'assistant', validFrom: todayIso() });
  const save = useMutation({
    mutationFn: () => client.registry.squads.assign(squadId, a),
    onSuccess: async () => {
      await onDone();
      onClose();
    },
  });
  const errs = problemFields(save.error);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('registry.squads.assign')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <SelectField
          label={t('registry.squads.coach')}
          value={a.coachId}
          onChange={(v) => setA({ ...a, coachId: v })}
          placeholder=""
          required
          error={errs.coachId}
          options={(coaches.data?.items ?? []).map((c) => ({
            value: c.id,
            label: `${pick(lang, c.nameEn, c.nameHi)} (${c.humanId})`,
          }))}
        />
        <SelectField
          label={t('registry.squads.roleLabel')}
          value={a.role}
          onChange={(v) => setA({ ...a, role: v as 'head' })}
          options={(['head', 'assistant'] as const).map((r) => ({
            value: r,
            label: t(`registry.squads.role.${r}`),
          }))}
        />
        <TextField
          label={t('registry.squads.from')}
          type="date"
          value={a.validFrom}
          onChange={(v) => setA({ ...a, validFrom: v })}
          required
        />
        {save.isError && !Object.keys(errs).length && (
          <p role="alert" className="text-sm text-danger">
            {save.error.message}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function EndDialog({
  squadId,
  assignmentId,
  onClose,
  onDone,
}: {
  squadId: string;
  assignmentId: string;
  onClose: () => void;
  onDone: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const [validTo, setTo] = useState(todayIso());
  const save = useMutation({
    mutationFn: () => client.registry.squads.endAssignment(squadId, assignmentId, validTo),
    onSuccess: async () => {
      await onDone();
      onClose();
    },
  });
  return (
    <Dialog
      open
      size="sm"
      onOpenChange={(o) => !o && onClose()}
      title={t('registry.squads.end')}
      description={t('registry.squads.endIntro')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            {t('registry.squads.end')}
          </Button>
        </>
      }
    >
      <TextField
        label={t('registry.squads.to')}
        type="date"
        value={validTo}
        onChange={setTo}
        error={problemFields(save.error).validTo}
        required
      />
      {save.isError && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {save.error.message}
        </p>
      )}
    </Dialog>
  );
}
