import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SEXES } from '@khel/core';
import { ApiError } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Input, Select } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../lib/session';
import { useCorrectionValue } from '../registry/CorrectionsPage';

const TONE = { pending: 'insight', approved: 'action', rejected: 'neutral' } as const;

/** Ask for a wrong profile detail to be fixed; the institution head approves it (FR-REG-10). */
export function CorrectionCard({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const show = useCorrectionValue();
  const [field, setField] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();
  const allowed = can('corrections.request') !== undefined;
  const fields = useQuery({
    queryKey: ['corrections', 'fields'],
    queryFn: () => client.registry.corrections.fields(),
    enabled: allowed,
    staleTime: 300_000,
  });
  const mine = useQuery({
    queryKey: ['corrections', 'mine', athleteId],
    queryFn: () => client.registry.corrections.list({ athleteId }),
    enabled: allowed,
  });
  const send = useMutation({
    mutationFn: () => client.registry.corrections.request(athleteId, field, value.trim()),
    onSuccess: async () => {
      toast({ message: t('corrections.submitted'), tone: 'success' });
      setField('');
      setValue('');
      await qc.invalidateQueries({ queryKey: ['corrections'] });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? (err.problem?.detail ?? err.message) : t('errors.networkNotSaved')),
  });
  if (!allowed) return null;

  return (
    <Card aria-label={t('corrections.portalTitle')}>
      <CardHeader title={t('corrections.portalTitle')} description={t('corrections.portalIntro')} />
      <CardBody className="flex flex-col gap-4">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setError(undefined);
            send.mutate();
          }}
        >
          <Field label={t('corrections.field')} required>
            {({ id }) => (
              <Select
                id={id}
                value={field}
                onChange={(e) => {
                  setField(e.target.value);
                  setValue('');
                }}
              >
                <option value="" />
                {(fields.data ?? []).map((f) => (
                  <option key={f} value={f}>
                    {t(`corrections.fields.${f}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {field && (
            <Field label={t('corrections.newValue')} error={error} required>
              {({ id, describedBy, invalid }) =>
                field === 'sex' ? (
                  <Select
                    id={id}
                    aria-invalid={invalid}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  >
                    <option value="" />
                    {SEXES.map((x) => (
                      <option key={x} value={x}>
                        {t(`sex.${x}`)}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    aria-invalid={invalid}
                    type={field === 'date_of_birth' ? 'date' : 'text'}
                    maxLength={200}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  />
                )
              }
            </Field>
          )}
          <Button
            type="submit"
            className="self-start"
            loading={send.isPending}
            disabled={!field || !value.trim()}
          >
            {t('corrections.submit')}
          </Button>
        </form>
        {!!mine.data?.length && (
          <section aria-label={t('corrections.mine')} className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">{t('corrections.mine')}</h3>
            <ul className="flex flex-col divide-y divide-line text-sm">
              {mine.data.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    {t(`corrections.fields.${c.field}`)}:{' '}
                    <span className="font-medium">{show(c.field, c.newValue)}</span>
                  </span>
                  <Badge tone={TONE[c.status]}>{t(`corrections.status.${c.status}`)}</Badge>
                  {c.decisionReason && <p className="w-full text-ink-muted">{c.decisionReason}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardBody>
    </Card>
  );
}
