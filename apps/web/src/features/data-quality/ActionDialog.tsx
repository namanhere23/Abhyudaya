import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { DqAction, DqIssue } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Field, Textarea } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../lib/session';
import { problemFields } from '../registry/shared';

export const ACTIONS: DqAction[] = ['verified', 'corrected', 'retest_requested', 'dismissed'];
const MIN_NOTE = 3;

/** One action on a data-quality issue, always with a note saying what was checked (P17 workbench). */
export function ActionDialog({ issue, onClose }: { issue: DqIssue | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [action, setAction] = useState<DqAction>('verified');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (issue) {
      setAction('verified');
      setNote('');
    }
  }, [issue]);
  const act = useMutation({
    mutationFn: () => client.dashboards.dataQuality.act(issue!.id, { action, note: note.trim() }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['dq'] });
      toast({ message: t('dq.done'), tone: 'success' });
      onClose();
    },
  });
  const errors = problemFields(act.error);
  return (
    <Dialog
      open={Boolean(issue)}
      onOpenChange={(o) => !o && onClose()}
      title={t('dq.act')}
      description={issue ? t(`dq.kind.${issue.kind}`) : undefined}
      footer={
        <Button loading={act.isPending} disabled={note.trim().length < MIN_NOTE} onClick={() => act.mutate()}>
          {t('dq.record')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t('dq.filter.status')}</legend>
          {ACTIONS.map((a) => (
            <label key={a} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="dq-action"
                className="mt-1"
                value={a}
                checked={action === a}
                onChange={() => setAction(a)}
              />
              <span>
                <span className="font-medium">{t(`dq.action.${a}`)}</span>
                <span className="block text-ink-muted">{t(`dq.actionHelp.${a}`)}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <Field label={t('dq.note')} required error={errors.note}>
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              rows={3}
              maxLength={1000}
              placeholder={t('dq.notePlaceholder')}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
        </Field>
        {act.isError && !Object.keys(errors).length && (
          <p role="alert" className="text-sm text-danger">
            {act.error instanceof Error ? act.error.message : String(act.error)}
          </p>
        )}
      </div>
    </Dialog>
  );
}
