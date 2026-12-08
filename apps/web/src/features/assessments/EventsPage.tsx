import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { MEASUREMENT_METHODS, uuidv7, type MeasurementMethod } from '@khel/core';
import type { EventStatus } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Switch } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextField } from '../registry/form';
import { PageHeader, pick, problemFields, todayIso, useLang } from '../registry/shared';
import { EventStatusBadge } from './shared';

const STATUSES: EventStatus[] = ['planned', 'in_progress', 'submitted', 'locked'];

/** Test days in scope, newest first, with how many results are in and how many are held. */
export function EventsPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') ?? '') as EventStatus | '';
  const [planning, setPlanning] = useState(false);
  const q = useQuery({
    queryKey: ['assessment', 'events', status],
    queryFn: () => client.assessment.events.list({ status: status || undefined }),
  });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('assessment.events.title')}
        intro={t('assessment.events.intro')}
        actions={
          can('assessments.manage') !== undefined && (
            <Button onClick={() => setPlanning(true)}>{t('assessment.events.new')}</Button>
          )
        }
      />
      <ResultBreakdown title={t('pageHighlights.testDays')} labels={q.data?.map((e) => t(`assessment.status.${e.status}`))} />
      <SelectField
        className="max-w-xs"
        label={t('assessment.events.status')}
        value={status}
        placeholder={t('assessment.events.allStatuses')}
        onChange={(v) => setParams(v ? { status: v } : {})}
        options={STATUSES.map((s) => ({ value: s, label: t(`assessment.status.${s}`) }))}
      />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('assessment.events.empty')}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
          <table className="w-full text-sm">
            <thead className="bg-sunken text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.events.date')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.events.who')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.plan.battery')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('assessment.events.results')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('assessment.events.held')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.events.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.map((e) => (
                <tr key={e.id} className="hover:bg-sunken">
                  <td className="px-3 py-2 whitespace-nowrap tabular">
                    <Link className="font-medium underline" to={`/assessments/events/${e.id}`}>
                      {fmtDate(e.heldOn ?? e.scheduledOn)}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    {e.name || e.squadName || t('assessment.events.wholeInstitution')}
                    <span className="block text-xs text-ink-muted">{e.institutionName}</span>
                  </td>
                  <td className="px-3 py-2">
                    {e.batteryName
                      ? pick(lang, e.batteryName, e.batteryNameHi)
                      : t('assessment.plan.batteryAuto')}
                  </td>
                  <td className="px-3 py-2 text-end tabular">{fmtNumber(e.results)}</td>
                  <td className="px-3 py-2 text-end tabular">{e.held ? fmtNumber(e.held) : '—'}</td>
                  <td className="px-3 py-2">
                    <EventStatusBadge status={e.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {planning && <PlanDialog onClose={() => setPlanning(false)} />}
    </div>
  );
}

/** Plans a test day for a squad, or (supervisors) a whole institution. */
function PlanDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const id = useMemo(() => uuidv7(), []); // a retried save stays one test day
  const coachOnly = can('assessments.manage') === 'own';
  const squads = useQuery({
    queryKey: ['registry', 'squads', 'active'],
    queryFn: () => client.registry.squads.list({ active: true }),
  });
  const batteries = useQuery({
    queryKey: ['assessment', 'batteries'],
    queryFn: () => client.assessment.batteries(),
  });
  const [squadId, setSquadId] = useState('');
  const [institutionId, setInstitutionId] = useState('');
  const [batteryId, setBatteryId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [name, setName] = useState('');
  const [surface, setSurface] = useState('');
  const [indoor, setIndoor] = useState(false);
  const [temp, setTemp] = useState('');
  const [timing, setTiming] = useState<string>('electronic');

  const institutions = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of squads.data ?? []) m.set(s.institutionId, s.institutionName);
    return [...m].map(([value, label]) => ({ value, label }));
  }, [squads.data]);
  const squad = squads.data?.find((s) => s.id === squadId);
  const inst = squad?.institutionId ?? institutionId;
  const create = useMutation({
    mutationFn: () =>
      client.assessment.events.create({
        id,
        institutionId: inst,
        squadId: squadId || null,
        batteryId: batteryId || null,
        name: name.trim() || null,
        scheduledOn: date,
        surface: surface.trim() || null,
        indoor,
        temperatureC: temp === '' ? null : Number(temp),
        timingMethod: (timing || null) as MeasurementMethod | null,
      }),
    onSuccess: async (ev) => {
      toast({ tone: 'success', message: t('assessment.plan.created') });
      await qc.invalidateQueries({ queryKey: ['assessment', 'events'] });
      navigate(`/assessments/events/${ev.id}`);
    },
    onError: (e) => toast({ tone: 'error', message: Object.values(problemFields(e))[0] ?? e.message }),
  });
  const ready = !!inst && (!coachOnly || !!squadId) && !!date;

  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => !o && onClose()}
      title={t('assessment.plan.title')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!ready} loading={create.isPending} onClick={() => create.mutate()}>
            {t('assessment.plan.create')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label={t('assessment.plan.squad')}
          value={squadId}
          required={coachOnly}
          placeholder={coachOnly ? '' : t('assessment.events.wholeInstitution')}
          hint={coachOnly ? undefined : t('assessment.plan.squadHint')}
          onChange={setSquadId}
          options={(squads.data ?? []).map((s) => ({
            value: s.id,
            label: `${s.name} (${s.institutionName})`,
          }))}
        />
        {!coachOnly && !squadId && (
          <SelectField
            label={t('assessment.plan.institution')}
            value={institutionId}
            required
            placeholder=""
            onChange={setInstitutionId}
            options={institutions}
          />
        )}
        <TextField label={t('assessment.plan.date')} type="date" value={date} onChange={setDate} required />
        <SelectField
          label={t('assessment.plan.battery')}
          value={batteryId}
          placeholder={t('assessment.plan.batteryAuto')}
          onChange={setBatteryId}
          options={(batteries.data ?? [])
            .filter((b) => b.active)
            .map((b) => ({ value: b.id, label: pick(lang, b.nameEn, b.nameHi) }))}
        />
        <TextField label={t('assessment.plan.name')} value={name} onChange={setName} />
        <TextField label={t('assessment.plan.surface')} value={surface} onChange={setSurface} />
        <TextField
          label={t('assessment.plan.temperature')}
          value={temp}
          inputMode="numeric"
          onChange={(v) => setTemp(v.replace(/[^\d.-]/g, ''))}
        />
        <SelectField
          label={t('assessment.plan.timing')}
          value={timing}
          placeholder="—"
          onChange={setTiming}
          options={MEASUREMENT_METHODS.map((m) => ({ value: m, label: t(`assessment.method.${m}`) }))}
        />
        <Switch checked={indoor} onCheckedChange={setIndoor} label={t('assessment.plan.indoor')} />
      </div>
    </Dialog>
  );
}
