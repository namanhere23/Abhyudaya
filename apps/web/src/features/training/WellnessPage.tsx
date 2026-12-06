import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { WELLNESS_ITEMS, wellnessTotal, type WellnessItem } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/overlays';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextField, TextAreaField } from '../registry/form';
import { PageHeader, pick, problemFields, todayIso, useLang } from '../registry/shared';

/** Wellness (FR-TRN-07): red-flag check-ins to follow up, and a check-in form. */
export function WellnessPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const flags = useQuery({
    queryKey: ['training', 'wellness', 'flags'],
    queryFn: () => client.training.wellness.flags(),
  });
  const follow = useMutation({
    mutationFn: (id: string) => client.training.wellness.followUp(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['training'] }),
  });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('training.wellness.title')}
        intro={t('training.wellness.intro')}
        actions={
          can('wellness.submit') !== undefined && (
            <Button onClick={() => setAdding(true)}>{t('training.wellness.newCheckin')}</Button>
          )
        }
      />
      <Card>
        <CardHeader title={t('training.wellness.flagsTitle')} />
        <CardBody>
          {flags.isPending ? (
            <Skeleton className="h-32" />
          ) : flags.isError ? (
            <ErrorState error={flags.error} onRetry={() => void flags.refetch()} />
          ) : !flags.data.length ? (
            <EmptyState>{t('training.wellness.flagsEmpty')}</EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {flags.data.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <div>
                    <Link className="font-medium underline" to={`/athletes/${f.athleteId}`}>
                      {pick(lang, f.athleteName, f.athleteNameHi)}
                    </Link>
                    <p className="text-sm text-ink-muted tabular">
                      {fmtDate(f.checkinDate)} · {lowItems(t, f)} ·{' '}
                      {t('training.wellness.total', { total: wellnessTotal(f) })}
                    </p>
                  </div>
                  {can('training.record') !== undefined && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={follow.isPending && follow.variables === f.id}
                      onClick={() => follow.mutate(f.id)}
                    >
                      {t('training.wellness.followUp')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
      {adding && <CheckinDialog onClose={() => setAdding(false)} />}
    </div>
  );
}

function lowItems(t: TFunction, s: Record<WellnessItem, number>) {
  const low = WELLNESS_ITEMS.filter((i) => s[i] <= 2).map((i) => t(`training.wellness.items.${i}`));
  return low.length
    ? t('training.wellness.flagItems', { items: low.join(', ') })
    : t('training.wellness.flagged');
}

/** Recent check-ins for one athlete (profile Training tab). */
export function WellnessHistory({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['training', 'wellness', athleteId],
    queryFn: () => client.training.wellness.list(athleteId),
  });
  return (
    <Card>
      <CardHeader title={t('training.wellness.history')} />
      <CardBody>
        {q.isPending ? (
          <Skeleton className="h-24" />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : !q.data.length ? (
          <p className="text-sm text-ink-muted">{t('training.wellness.historyEmpty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-ink-muted">
                <tr>
                  <th className="py-1 pe-3 text-start font-medium">{t('training.sessions.date')}</th>
                  {WELLNESS_ITEMS.map((i) => (
                    <th key={i} className="px-2 py-1 text-end font-medium">
                      {t(`training.wellness.items.${i}`)}
                    </th>
                  ))}
                  <th className="ps-2 py-1 text-start font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {[...q.data].reverse().map((c) => (
                  <tr key={c.id}>
                    <td className="py-1.5 pe-3 tabular">{fmtDate(c.checkinDate)}</td>
                    {WELLNESS_ITEMS.map((i) => (
                      <td
                        key={i}
                        className={cn(
                          'px-2 py-1.5 text-end tabular',
                          c[i] <= 1 && 'font-semibold text-danger',
                        )}
                      >
                        {c[i]}
                      </td>
                    ))}
                    <td className="ps-2 py-1.5 text-xs">
                      {c.redFlag &&
                        (c.followedUpAt ? t('training.wellness.followedUp') : t('training.wellness.flagged'))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function CheckinDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const athletes = useQuery({
    queryKey: ['registry', 'athletes', 'picker'],
    queryFn: () => client.registry.athletes.list({ limit: 200 }),
  });
  const [f, setF] = useState({
    athleteId: '',
    checkinDate: todayIso(),
    note: '',
    sleep: 3,
    fatigue: 3,
    soreness: 3,
    stress: 3,
    mood: 3,
  });
  const save = useMutation({
    mutationFn: () => client.training.wellness.submit({ ...f, note: f.note.trim() || null }),
    onSuccess: async (r) => {
      toast({
        message: t(r.redFlag ? 'training.wellness.savedFlag' : 'training.wellness.saved'),
        tone: 'success',
      });
      await qc.invalidateQueries({ queryKey: ['training'] });
      onClose();
    },
  });
  const errs = problemFields(save.error);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('training.wellness.newCheckin')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={save.isPending} disabled={!f.athleteId} onClick={() => save.mutate()}>
            {t('training.wellness.submit')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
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
          label={t('training.sessions.date')}
          type="date"
          value={f.checkinDate}
          onChange={(v) => setF({ ...f, checkinDate: v })}
          error={errs.checkinDate}
          required
        />
        {WELLNESS_ITEMS.map((item) => (
          <ScaleRow key={item} item={item} value={f[item]} onChange={(v) => setF({ ...f, [item]: v })} />
        ))}
        <TextAreaField
          label={t('training.wellness.note')}
          hint={can('medical.view') === undefined ? t('training.wellness.noteHidden') : undefined}
          value={f.note}
          onChange={(v) => setF({ ...f, note: v })}
          rows={2}
          maxLength={1000}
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

function ScaleRow({
  item,
  value,
  onChange,
}: {
  item: WellnessItem;
  value: number;
  onChange: (v: number) => void;
}) {
  const { t } = useTranslation();
  const id = `wellness-${item}`;
  return (
    <div>
      <p id={id} className="text-sm font-medium">
        {t(`training.wellness.items.${item}`)}
      </p>
      <div role="group" aria-labelledby={id} className="mt-1 grid grid-cols-5 gap-1">
        {[1, 2, 3, 4, 5].map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={cn(
              'flex h-11 flex-col items-center justify-center rounded-[var(--radius-input)] border text-sm font-semibold tabular',
              value === v
                ? 'border-transparent bg-action text-action-ink'
                : 'border-line-strong hover:bg-sunken',
            )}
          >
            {v}
            {(v === 1 || v === 3 || v === 5) && (
              <span className="text-[10px] font-normal leading-none">
                {t(`training.wellness.scale.${v}`)}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
