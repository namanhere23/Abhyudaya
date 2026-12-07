import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { addDays, isoDate, istToday } from '@khel/core';
import type { CaseDetail } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { useSession } from '../../lib/session';
import { useCaseActionHandlers, useCodes } from './shared';

export type CaseDialogKind = 'resolve' | 'dismiss' | 'snooze' | 'plan';

/** The dialogs behind the case actions that need more than one click. */
export function CaseDialog({
  kind,
  c,
  maxSnoozeDays,
  onClose,
}: {
  kind: CaseDialogKind;
  c: CaseDetail;
  maxSnoozeDays: number;
  onClose: () => void;
}) {
  if (kind === 'plan') return <PlanDialog c={c} onClose={onClose} />;
  if (kind === 'snooze') return <SnoozeDialog c={c} maxDays={maxSnoozeDays} onClose={onClose} />;
  return <CloseDialog kind={kind} c={c} onClose={onClose} />;
}

function CodeSelect({
  label,
  category,
  value,
  onChange,
  error,
  disabled,
}: {
  label: string;
  category: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  disabled?: (code: string) => boolean;
}) {
  const { t } = useTranslation();
  const codes = useCodes(category);
  return (
    <Field label={label} error={error} required>
      {({ id, describedBy, invalid }) => (
        <Select
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{t('alerts.chooseOne')}</option>
          {codes.map((o) => (
            <option key={o.code} value={o.code} disabled={disabled?.(o.code)}>
              {o.label}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function Footer({
  onClose,
  onSave,
  busy,
  label,
}: {
  onClose: () => void;
  onSave: () => void;
  busy: boolean;
  label: string;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Button variant="ghost" onClick={onClose}>
        {t('common.cancel')}
      </Button>
      <Button loading={busy} onClick={onSave}>
        {label}
      </Button>
    </>
  );
}

/** Resolve (with an outcome) or dismiss (with a reason). */
function CloseDialog({
  kind,
  c,
  onClose,
}: {
  kind: 'resolve' | 'dismiss';
  c: CaseDetail;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const h = useCaseActionHandlers(c.id);
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const resolving = kind === 'resolve';
  const save = useMutation({
    mutationFn: () =>
      client.alerts.cases.transition(c.id, {
        to: resolving ? 'resolved' : 'dismissed',
        version: c.version,
        note: note.trim() || undefined,
        ...(resolving ? { outcomeCode: code } : { dismissReasonCode: code }),
      }),
    onSuccess: async () => {
      await h.onSuccess();
      onClose();
    },
    onError: h.onError,
  });
  const title = resolving ? t('alerts.resolveDialog.title') : t('alerts.dismissDialog.title');
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      footer={
        <Footer
          onClose={onClose}
          busy={save.isPending}
          label={resolving ? t('alerts.actions.resolve') : t('alerts.actions.dismiss')}
          onSave={() => {
            setTried(true);
            if (code) save.mutate();
          }}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <CodeSelect
          label={resolving ? t('alerts.resolveDialog.outcome') : t('alerts.dismissDialog.reason')}
          category={resolving ? 'case_outcome' : 'dismiss_reason'}
          value={code}
          onChange={setCode}
          error={tried && !code ? t('common.required') : undefined}
          disabled={(v) => resolving && v === 'recovered' && !c.hasFollowUpResult}
        />
        {resolving && !c.hasFollowUpResult && (
          <p className="text-xs text-ink-muted">{t('alerts.resolveDialog.recoveredNeedsFollowUp')}</p>
        )}
        <Field label={t('alerts.resolveDialog.note')}>
          {({ id }) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>
    </Dialog>
  );
}

function SnoozeDialog({ c, maxDays, onClose }: { c: CaseDetail; maxDays: number; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const h = useCaseActionHandlers(c.id);
  const today = istToday();
  const min = isoDate(addDays(today, 1));
  const max = isoDate(addDays(today, maxDays));
  const [until, setUntil] = useState(isoDate(addDays(today, 7 > maxDays ? maxDays : 7)));
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const badDate = !until || until < min || until > max;
  const save = useMutation({
    mutationFn: () =>
      client.alerts.cases.snooze(c.id, {
        until,
        reasonCode: reason,
        note: note.trim() || undefined,
        version: c.version,
      }),
    onSuccess: async () => {
      await h.onSuccess();
      onClose();
    },
    onError: h.onError,
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('alerts.snoozeDialog.title')}
      footer={
        <Footer
          onClose={onClose}
          busy={save.isPending}
          label={t('alerts.actions.snooze')}
          onSave={() => {
            setTried(true);
            if (reason && !badDate) save.mutate();
          }}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label={t('alerts.snoozeDialog.until')}
          hint={t('alerts.snoozeDialog.untilHint', { days: maxDays })}
          error={tried && badDate ? t('alerts.snoozeDialog.untilHint', { days: maxDays }) : undefined}
          required
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="date"
              min={min}
              max={max}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={until}
              onChange={(e) => setUntil(e.target.value)}
            />
          )}
        </Field>
        <CodeSelect
          label={t('alerts.snoozeDialog.reason')}
          category="snooze_reason"
          value={reason}
          onChange={setReason}
          error={tried && !reason ? t('common.required') : undefined}
        />
        <Field label={t('alerts.snoozeDialog.note')}>
          {({ id }) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>
    </Dialog>
  );
}

function PlanDialog({ c, onClose }: { c: CaseDetail; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const h = useCaseActionHandlers(c.id);
  const [type, setType] = useState('');
  const [dueOn, setDue] = useState('');
  const [followUpOn, setFollowUp] = useState('');
  const [notes, setNotes] = useState('');
  const [tried, setTried] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      client.alerts.cases.addIntervention(c.id, {
        typeCode: type,
        dueOn: dueOn || undefined,
        followUpOn: followUpOn || undefined,
        notes: notes.trim() || undefined,
      }),
    onSuccess: async () => {
      await h.onSuccess(t('alerts.planned'));
      onClose();
    },
    onError: h.onError,
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('alerts.planDialog.title')}
      footer={
        <Footer
          onClose={onClose}
          busy={save.isPending}
          label={t('common.save')}
          onSave={() => {
            setTried(true);
            if (type) save.mutate();
          }}
        />
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <CodeSelect
            label={t('alerts.planDialog.type')}
            category="intervention_type"
            value={type}
            onChange={setType}
            error={tried && !type ? t('common.required') : undefined}
          />
        </div>
        <Field label={t('alerts.planDialog.dueOn')}>
          {({ id }) => <Input id={id} type="date" value={dueOn} onChange={(e) => setDue(e.target.value)} />}
        </Field>
        <Field label={t('alerts.planDialog.followUpOn')} hint={t('alerts.planDialog.followUpHint')}>
          {({ id, describedBy }) => (
            <Input
              id={id}
              type="date"
              aria-describedby={describedBy}
              value={followUpOn}
              onChange={(e) => setFollowUp(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('alerts.planDialog.notes')} className="sm:col-span-2">
          {({ id }) => <Textarea id={id} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
      </div>
    </Dialog>
  );
}
