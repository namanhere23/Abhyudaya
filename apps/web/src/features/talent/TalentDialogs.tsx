import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { WATCHLIST_ACTIONS, type WatchlistAction } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { Field, Select, Textarea } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { ErrorState } from '../../components/ui/states';
import { useSession } from '../../lib/session';

const MIN_REASON = 5;

/** A coach nominates an athlete for district review (FR-TAL-02). */
export function NominateDialog({
  athleteId,
  name,
  onClose,
}: {
  athleteId: string;
  name: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const bad = reason.trim().length < MIN_REASON;
  const save = useMutation({
    mutationFn: () =>
      client.talent.nominations.create({
        athleteId,
        reason: reason.trim(),
        evidence: note.trim() ? { note: note.trim() } : undefined,
      }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('talent.nominate.sent') });
      await qc.invalidateQueries({ queryKey: ['talent'] });
      onClose();
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('talent.nominate.title', { name })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              setTried(true);
              if (!bad) save.mutate();
            }}
          >
            {t('talent.nominate.send')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field
          label={t('talent.nominate.reason')}
          hint={t('talent.nominate.reasonHint')}
          error={tried && bad ? t('talent.nominate.reasonHint') : undefined}
          required
        >
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              rows={3}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('talent.nominate.note')}>
          {({ id }) => (
            <Textarea
              id={id}
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
        </Field>
        {save.isError && <ErrorState error={save.error} />}
      </div>
    </Dialog>
  );
}

/** A district review action, always with a reason (FR-TAL-03). */
export function ReviewDialog({
  athleteId,
  name,
  onClose,
}: {
  athleteId: string;
  name: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [action, setAction] = useState<WatchlistAction>('monitor');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const bad = reason.trim().length < MIN_REASON;
  const save = useMutation({
    mutationFn: () => client.talent.review(athleteId, { action, reason: reason.trim() }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('talent.review.saved') });
      await qc.invalidateQueries({ queryKey: ['talent'] });
      onClose();
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('talent.review.title', { name })}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              setTried(true);
              if (!bad) save.mutate();
            }}
          >
            {t('talent.review.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('talent.review.action')}>
          {({ id }) => (
            <Select id={id} value={action} onChange={(e) => setAction(e.target.value as WatchlistAction)}>
              {WATCHLIST_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {t(`talent.action.${a}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label={t('talent.review.reason')}
          hint={t('talent.review.reasonHint')}
          error={tried && bad ? t('talent.nominate.reasonHint') : undefined}
          required
        >
          {({ id, describedBy, invalid }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              rows={3}
              maxLength={1000}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </Field>
        {save.isError && <ErrorState error={save.error} />}
      </div>
    </Dialog>
  );
}
