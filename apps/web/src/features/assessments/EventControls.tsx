import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { EVIDENCE_MAX_BYTES, MEASUREMENT_METHODS, type MeasurementMethod } from '@khel/core';
import { ApiError, type AssessmentEvent, type EventAction } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { Switch } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextField } from '../registry/form';
import { fileToBase64, pick, useLang } from '../registry/shared';
import { EVIDENCE_TYPES, EventStatusBadge } from './shared';

/** Which actions the viewer may take now. Locking and reopening are for supervisors, not the squad coach. */
export function availableActions(ev: AssessmentEvent, rule: string | undefined): EventAction[] {
  if (rule === undefined) return [];
  const supervisor = rule !== 'own';
  const out: EventAction[] = [];
  if (ev.status === 'planned') out.push('start');
  if ((ev.status === 'planned' || ev.status === 'in_progress') && ev.results > 0) out.push('submit');
  if (ev.status === 'submitted' && supervisor) out.push('lock', 'reopen');
  return out;
}

/** The test day's header: who and when, conditions, the status workflow, score sheets and the sheet photo. */
export function EventControls({ event: ev }: { event: AssessmentEvent }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const photo = useRef<HTMLInputElement>(null);
  const rule = can('assessments.manage');
  const refresh = () => qc.invalidateQueries({ queryKey: ['assessment'] });

  const act = useMutation({
    mutationFn: (a: EventAction) => client.assessment.events.act(ev.id, a),
    onSuccess: async (_r, a) => {
      toast({ tone: 'success', message: t(`assessment.action.done.${a}`) });
      await refresh();
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const upload = useMutation({
    mutationFn: async (file: File) =>
      client.assessment.events.attachSheetPhoto(ev.id, {
        fileName: file.name,
        mimeType: file.type as 'image/jpeg',
        dataBase64: await fileToBase64(file),
      }),
    onSuccess: () => toast({ tone: 'success', message: t('assessment.sheets.photoDone') }),
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });

  const printSheets = async () => {
    const html = await client.assessment.events.sheetHtml(ev.id);
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const conditions = [
    ev.surface,
    ev.indoor === null ? null : ev.indoor ? t('assessment.plan.indoor') : null,
    ev.temperatureC === null ? null : `${ev.temperatureC} °C`,
    ev.timingMethod ? t(`assessment.method.${ev.timingMethod}`) : null,
  ].filter(Boolean);

  return (
    <Card>
      <CardBody className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {ev.name || ev.squadName || t('assessment.events.wholeInstitution')}
            </h1>
            <p className="text-ink-muted">
              {ev.institutionName}, {fmtDate(ev.heldOn ?? ev.scheduledOn)}
              {ev.batteryName && `, ${pick(lang, ev.batteryName, ev.batteryNameHi)}`}
            </p>
          </div>
          <EventStatusBadge status={ev.status} />
        </div>
        <p className="text-sm">
          <span className="font-medium">{t('assessment.conditions.title')}: </span>
          {conditions.length ? conditions.join(', ') : t('assessment.conditions.none')}
        </p>
        <div className="flex flex-wrap gap-2">
          {availableActions(ev, rule).map((a) => (
            <Button
              key={a}
              variant={a === 'submit' || a === 'lock' ? 'primary' : 'secondary'}
              loading={act.isPending && act.variables === a}
              onClick={() => {
                if (a === 'submit' && !window.confirm(t('assessment.action.confirmSubmit'))) return;
                act.mutate(a);
              }}
            >
              {t(`assessment.action.${a}`)}
            </Button>
          ))}
          {rule !== undefined && ev.status !== 'locked' && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              {t('assessment.conditions.edit')}
            </Button>
          )}
          <Button variant="secondary" onClick={() => void printSheets()}>
            {t('assessment.sheets.print')}
          </Button>
          {rule !== undefined && (
            <>
              <Button variant="ghost" loading={upload.isPending} onClick={() => photo.current?.click()}>
                {t('assessment.sheets.photo')}
              </Button>
              <input
                ref={photo}
                type="file"
                accept={EVIDENCE_TYPES}
                capture="environment"
                className="sr-only"
                tabIndex={-1}
                aria-label={t('assessment.sheets.photo')}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  if (f.size > EVIDENCE_MAX_BYTES)
                    toast({ tone: 'error', message: t('assessment.verify.tooLarge') });
                  else upload.mutate(f);
                }}
              />
            </>
          )}
        </div>
      </CardBody>
      {editing && <ConditionsDialog event={ev} onClose={() => setEditing(false)} onSaved={refresh} />}
    </Card>
  );
}

function ConditionsDialog({
  event: ev,
  onClose,
  onSaved,
}: {
  event: AssessmentEvent;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const toast = useToast();
  const [surface, setSurface] = useState(ev.surface ?? '');
  const [indoor, setIndoor] = useState(ev.indoor ?? false);
  const [temp, setTemp] = useState(ev.temperatureC === null ? '' : String(ev.temperatureC));
  const [timing, setTiming] = useState<string>(ev.timingMethod ?? '');
  const save = useMutation({
    mutationFn: () =>
      client.assessment.events.update(ev.id, {
        version: ev.version,
        surface: surface.trim() || null,
        indoor,
        temperatureC: temp === '' ? null : Number(temp),
        timingMethod: (timing || null) as MeasurementMethod | null,
      }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('assessment.conditions.saved') });
      await onSaved();
      onClose();
    },
    onError: (e) =>
      toast({
        tone: 'error',
        message: e instanceof ApiError && e.status === 412 ? t('assessment.conditions.stale') : e.message,
      }),
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('assessment.conditions.edit')}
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
        <TextField label={t('assessment.plan.surface')} value={surface} onChange={setSurface} />
        <Switch checked={indoor} onCheckedChange={setIndoor} label={t('assessment.plan.indoor')} />
        <TextField
          label={t('assessment.plan.temperature')}
          value={temp}
          onChange={(v) => setTemp(v.replace(/[^\d.-]/g, ''))}
          inputMode="numeric"
        />
        <SelectField
          label={t('assessment.plan.timing')}
          value={timing}
          placeholder="—"
          onChange={setTiming}
          options={MEASUREMENT_METHODS.map((m) => ({ value: m, label: t(`assessment.method.${m}`) }))}
        />
      </div>
    </Dialog>
  );
}
