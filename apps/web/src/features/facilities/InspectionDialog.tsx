import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FacilityConditionCode } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { problemFields, todayIso } from '../registry/shared';

export const CONDITIONS: FacilityConditionCode[] = ['good', 'fair', 'poor', 'unavailable'];

/** Records an inspection (FR-REG facilities, P17): date, condition and notes; shows earlier ones. */
export function InspectionDialog({
  facility,
  onClose,
  canInspect,
}: {
  facility: { id: string; label: string; condition: FacilityConditionCode } | null;
  onClose: () => void;
  canInspect: boolean;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [inspectedOn, setOn] = useState(todayIso());
  const [condition, setCondition] = useState<FacilityConditionCode>('good');
  const [notes, setNotes] = useState('');
  useEffect(() => {
    if (facility) {
      setOn(todayIso());
      setCondition(facility.condition);
      setNotes('');
    }
  }, [facility]);
  const history = useQuery({
    queryKey: ['facilities', 'inspections', facility?.id],
    queryFn: () => client.dashboards.facilities.inspections(facility!.id),
    enabled: Boolean(facility),
  });
  const save = useMutation({
    mutationFn: () =>
      client.dashboards.facilities.inspect(facility!.id, {
        inspectedOn,
        condition,
        notes: notes.trim() || undefined,
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['facilities'] });
      toast({ message: t('facilities.saved'), tone: 'success' });
      onClose();
    },
  });
  const errors = problemFields(save.error);
  return (
    <Dialog
      open={Boolean(facility)}
      onOpenChange={(o) => !o && onClose()}
      title={t('facilities.form.title', { facility: facility?.label ?? '' })}
      footer={
        canInspect && (
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            {t('facilities.form.save')}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-4">
        {canInspect && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('facilities.form.inspectedOn')} required error={errors.inspectedOn}>
                {({ id }) => (
                  <Input
                    id={id}
                    type="date"
                    max={todayIso()}
                    value={inspectedOn}
                    onChange={(e) => setOn(e.target.value)}
                  />
                )}
              </Field>
              <Field label={t('facilities.form.condition')} required>
                {({ id }) => (
                  <Select
                    id={id}
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as FacilityConditionCode)}
                  >
                    {CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {t(`registry.facilities.condition.${c}`)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <Field label={t('facilities.form.notes')}>
              {({ id }) => (
                <Textarea
                  id={id}
                  rows={3}
                  maxLength={1000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              )}
            </Field>
            {save.isError && !Object.keys(errors).length && (
              <p role="alert" className="text-sm text-danger">
                {save.error instanceof Error ? save.error.message : String(save.error)}
              </p>
            )}
          </>
        )}
        <section>
          <h3 className="text-sm font-semibold">{t('facilities.history')}</h3>
          {history.data?.length ? (
            <ul className="mt-2 divide-y divide-line text-sm">
              {history.data.map((h) => (
                <li key={h.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span className="tabular">{fmtDate(h.inspectedOn)}</span>
                  <span>{t(`registry.facilities.condition.${h.condition}`)}</span>
                  {h.notes && <span className="basis-full text-ink-muted">{h.notes}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-ink-muted">{t('facilities.noHistory')}</p>
          )}
        </section>
      </div>
    </Dialog>
  );
}
