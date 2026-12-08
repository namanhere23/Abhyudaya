import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import type { InjuryListItem, TrainingImpact } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextField, TextAreaField } from '../registry/form';
import { PageHeader, pick, problemFields, todayIso, useLang } from '../registry/shared';
import { useCodeLabel, useCodes } from './shared';

const IMPACTS: TrainingImpact[] = ['full', 'modified', 'none'];

/** Injuries (FR-TRN-06): who is injured, how it limits training, and the return to training. */
export function InjuriesPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const label = useCodeLabel();
  const [params, setParams] = useSearchParams();
  const show = params.get('show') === 'all' ? 'all' : 'open';
  const [recording, setRecording] = useState(false);
  const [editing, setEditing] = useState<InjuryListItem | null>(null);
  const record = can('injuries.record') !== undefined;
  const q = useQuery({
    queryKey: ['training', 'injuries', show],
    queryFn: () => client.training.injuries.list(show === 'open' ? { open: true } : {}),
  });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('training.injuries.title')}
        intro={t('training.injuries.intro')}
        actions={
          record && <Button onClick={() => setRecording(true)}>{t('training.injuries.record')}</Button>
        }
      />
      <ResultBreakdown title={t('pageHighlights.byInjury')} labels={q.data?.map((i) => label('injury_type', i.type))} />
      <div role="group" aria-label={t('common.filters')} className="flex gap-2">
        {(['open', 'all'] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={show === s ? 'primary' : 'secondary'}
            aria-pressed={show === s}
            onClick={() => setParams({ show: s })}
          >
            {t(`training.injuries.show.${s}`)}
          </Button>
        ))}
      </div>
      {q.isPending ? (
        <Skeleton className="h-48" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('training.injuries.empty')}</EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line">
          {q.data.map((i) => (
            <li key={i.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p>
                  <Link className="font-medium underline" to={`/athletes/${i.athleteId}`}>
                    {pick(lang, i.athleteName, i.athleteNameHi)}
                  </Link>{' '}
                  <span className="text-sm text-ink-muted">
                    · {label('body_area', i.bodyArea)} · {label('injury_type', i.type)}
                  </span>
                </p>
                <p className="mt-0.5 text-sm text-ink-muted tabular">
                  {fmtDate(i.occurredOn)}
                  {i.expectedReturnOn &&
                    !i.returnedOn &&
                    ` · ${t('training.injuries.expectedReturn')}: ${fmtDate(i.expectedReturnOn)}`}
                  {i.returnedOn && ` · ${t('training.injuries.returnedOn')}: ${fmtDate(i.returnedOn)}`}
                </p>
                {i.medicalNotes && <p className="mt-1 text-sm">{i.medicalNotes}</p>}
              </div>
              <span className="flex items-center gap-2">
                <Badge tone={i.returnedOn ? 'neutral' : 'insight'}>
                  {i.returnedOn
                    ? t('training.injuries.closed')
                    : t(`training.injuries.impactValue.${i.trainingImpact}`)}
                </Badge>
                {record && !i.returnedOn && (
                  <Button size="sm" variant="secondary" onClick={() => setEditing(i)}>
                    {t('common.edit')}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {recording && (
        <RecordDialog athleteId={params.get('athlete') ?? ''} onClose={() => setRecording(false)} />
      )}
      {editing && <UpdateDialog injury={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function RecordDialog({ athleteId, onClose }: { athleteId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const medical = can('medical.view') !== undefined;
  const areas = useCodes('body_area');
  const types = useCodes('injury_type');
  const athletes = useQuery({
    queryKey: ['registry', 'athletes', 'picker'],
    queryFn: () => client.registry.athletes.list({ limit: 200 }),
  });
  const [f, setF] = useState({
    athleteId,
    occurredOn: todayIso(),
    bodyArea: '',
    type: '',
    trainingImpact: 'modified' as TrainingImpact,
    expectedReturnOn: '',
    medicalNotes: '',
  });
  const save = useMutation({
    mutationFn: () =>
      client.training.injuries.create({
        ...f,
        expectedReturnOn: f.expectedReturnOn || null,
        medicalNotes: medical ? f.medicalNotes.trim() || null : undefined,
      }),
    onSuccess: async () => {
      toast({ message: t('training.injuries.saved'), tone: 'success' });
      await qc.invalidateQueries({ queryKey: ['training'] });
      onClose();
    },
  });
  const errs = problemFields(save.error);
  const opt = (rows: { code: string; labelEn: string; labelHi: string }[]) =>
    rows.map((r) => ({ value: r.code, label: pick(lang, r.labelEn, r.labelHi) }));
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('training.injuries.record')}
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
          label={t('training.injuries.athlete')}
          value={f.athleteId}
          placeholder=""
          required
          error={errs.athleteId}
          onChange={(v) => setF({ ...f, athleteId: v })}
          options={(athletes.data?.items ?? []).map((a) => ({
            value: a.id,
            label: `${pick(lang, a.nameEn, a.nameHi)} (${a.humanId})`,
          }))}
        />
        <TextField
          label={t('training.injuries.occurredOn')}
          type="date"
          value={f.occurredOn}
          onChange={(v) => setF({ ...f, occurredOn: v })}
          error={errs.occurredOn}
          required
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label={t('training.injuries.bodyArea')}
            value={f.bodyArea}
            placeholder=""
            required
            error={errs.bodyArea}
            onChange={(v) => setF({ ...f, bodyArea: v })}
            options={opt(areas)}
          />
          <SelectField
            label={t('training.injuries.type')}
            value={f.type}
            placeholder=""
            required
            error={errs.type}
            onChange={(v) => setF({ ...f, type: v })}
            options={opt(types)}
          />
        </div>
        <SelectField
          label={t('training.injuries.impact')}
          value={f.trainingImpact}
          onChange={(v) => setF({ ...f, trainingImpact: v as TrainingImpact })}
          options={IMPACTS.map((i) => ({ value: i, label: t(`training.injuries.impactValue.${i}`) }))}
        />
        <TextField
          label={t('training.injuries.expectedReturn')}
          type="date"
          value={f.expectedReturnOn}
          onChange={(v) => setF({ ...f, expectedReturnOn: v })}
          error={errs.expectedReturnOn}
        />
        {medical ? (
          <TextAreaField
            label={t('training.injuries.medicalNotes')}
            value={f.medicalNotes}
            onChange={(v) => setF({ ...f, medicalNotes: v })}
            rows={3}
          />
        ) : (
          <p className="text-sm text-ink-muted">{t('training.injuries.medicalHidden')}</p>
        )}
        {save.isError && !Object.keys(errs).length && (
          <p role="alert" className="text-sm text-danger">
            {save.error.message}
          </p>
        )}
      </div>
    </Dialog>
  );
}

function UpdateDialog({ injury, onClose }: { injury: InjuryListItem; onClose: () => void }) {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const medical = can('medical.view') !== undefined;
  const [f, setF] = useState({
    trainingImpact: injury.trainingImpact,
    expectedReturnOn: injury.expectedReturnOn ?? '',
    returnedOn: '',
    medicalNotes: injury.medicalNotes ?? '',
  });
  const save = useMutation({
    mutationFn: () =>
      client.training.injuries.update(injury.id, {
        trainingImpact: f.returnedOn ? 'full' : f.trainingImpact,
        expectedReturnOn: f.expectedReturnOn || null,
        returnedOn: f.returnedOn || null,
        ...(medical ? { medicalNotes: f.medicalNotes.trim() || null } : {}),
        version: injury.version,
      }),
    onSuccess: async () => {
      toast({ message: t('training.injuries.updated'), tone: 'success' });
      await qc.invalidateQueries({ queryKey: ['training'] });
      onClose();
    },
  });
  const errs = problemFields(save.error);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={injury.athleteName}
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
          label={t('training.injuries.impact')}
          value={f.trainingImpact}
          onChange={(v) => setF({ ...f, trainingImpact: v as TrainingImpact })}
          options={IMPACTS.map((i) => ({ value: i, label: t(`training.injuries.impactValue.${i}`) }))}
        />
        <TextField
          label={t('training.injuries.expectedReturn')}
          type="date"
          value={f.expectedReturnOn}
          onChange={(v) => setF({ ...f, expectedReturnOn: v })}
          error={errs.expectedReturnOn}
        />
        <TextField
          label={t('training.injuries.returnedOn')}
          type="date"
          value={f.returnedOn}
          onChange={(v) => setF({ ...f, returnedOn: v })}
          error={errs.returnedOn}
          hint={t('training.injuries.markReturned')}
        />
        {medical && (
          <TextAreaField
            label={t('training.injuries.medicalNotes')}
            value={f.medicalNotes}
            onChange={(v) => setF({ ...f, medicalNotes: v })}
            rows={3}
          />
        )}
        {save.isError && !Object.keys(errs).length && (
          <p role="alert" className="text-sm text-danger">
            {save.error.message}
          </p>
        )}
      </div>
    </Dialog>
  );
}
