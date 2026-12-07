import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SELECTION_DECISIONS, type SelectionDecision } from '@khel/core';
import type { Candidate } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';

/** A panel decision; the reason is mandatory and kept with the record (FR-TAL-04). */
export function DecisionDialog({
  selectionId,
  candidate,
  onClose,
}: {
  selectionId: string;
  candidate: Candidate;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [decision, setDecision] = useState<SelectionDecision>(candidate.decision ?? 'selected');
  const [reason, setReason] = useState(candidate.decisionReason ?? '');
  const [tried, setTried] = useState(false);
  const bad = reason.trim().length < 5;
  const save = useMutation({
    mutationFn: () =>
      client.selections.decide(selectionId, candidate.id, { decision, reason: reason.trim() }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('talent.selection.decided') });
      await qc.invalidateQueries({ queryKey: ['selections'] });
      onClose();
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('talent.selection.decisionTitle', { code: candidate.name ?? candidate.maskedCode })}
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
            {t('talent.selection.saveDecision')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t('talent.selection.decision')}>
          {({ id }) => (
            <Select
              id={id}
              value={decision}
              onChange={(e) => setDecision(e.target.value as SelectionDecision)}
            >
              {SELECTION_DECISIONS.map((d) => (
                <option key={d} value={d}>
                  {t(`talent.decision.${d}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label={t('talent.selection.reason')}
          hint={t('talent.selection.reasonHint')}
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

/** Adds a panel member; people with a conflict are listed but cannot be chosen. */
export function AddPanelDialog({ selectionId, onClose }: { selectionId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const people = useQuery({
    queryKey: ['selections', selectionId, 'eligible-panel'],
    queryFn: () => client.selections.eligiblePanel(selectionId),
  });
  const [userId, setUserId] = useState('');
  const [expiresOn, setExpires] = useState('');
  const save = useMutation({
    mutationFn: () =>
      client.selections.addPanelMember(selectionId, { userId, expiresOn: expiresOn || undefined }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('talent.selection.panel.added') });
      await qc.invalidateQueries({ queryKey: ['selections'] });
      onClose();
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('talent.selection.panel.add')}
      description={t('talent.selection.panel.hint')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!userId} loading={save.isPending} onClick={() => save.mutate()}>
            {t('talent.selection.panel.add')}
          </Button>
        </>
      }
    >
      {people.isPending ? (
        <Skeleton className="h-24" />
      ) : people.isError ? (
        <ErrorState error={people.error} onRetry={() => void people.refetch()} />
      ) : (
        <div className="flex flex-col gap-4">
          <Field label={t('talent.selection.panel.user')} required>
            {({ id }) => (
              <Select id={id} value={userId} onChange={(e) => setUserId(e.target.value)}>
                <option value="" />
                {people.data.map((p) => (
                  <option key={p.userId} value={p.userId} disabled={p.onPanel || p.conflict !== null}>
                    {`${p.name} · ${p.title}${p.conflict ? ` · ${t(`talent.selection.panel.conflict.${p.conflict}`)}` : ''}`}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('talent.selection.panel.expiresOn')} hint={t('common.optional')}>
            {({ id }) => (
              <Input id={id} type="date" value={expiresOn} onChange={(e) => setExpires(e.target.value)} />
            )}
          </Field>
          {save.isError && <ErrorState error={save.error} />}
        </div>
      )}
    </Dialog>
  );
}
