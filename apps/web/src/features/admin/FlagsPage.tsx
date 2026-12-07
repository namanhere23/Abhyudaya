import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type FeatureFlag } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Select, Textarea } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';

/** Per-institution feature switches (FR-ADM-05). Every change names a reason and is logged. */
export function FlagsPage() {
  const { t } = useTranslation();
  const { client } = useSession();
  const flags = useQuery({ queryKey: ['admin', 'flags'], queryFn: () => client.admin.flags.list() });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('flags.title')} intro={t('flags.intro')} />
      {flags.isPending ? (
        <Skeleton className="h-60" />
      ) : flags.isError ? (
        <ErrorState error={flags.error} onRetry={() => void flags.refetch()} />
      ) : (
        flags.data.map((f) => <FlagCard key={f.key} flag={f} />)
      )}
    </div>
  );
}

function FlagCard({ flag }: { flag: FeatureFlag }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const institutions = useQuery({
    queryKey: ['registry', 'institutions', 'all'],
    queryFn: () => client.registry.institutions.list({ limit: 200 }),
  });
  const [institutionId, setInstitutionId] = useState('');
  const [value, setValue] = useState<'on' | 'off' | 'default'>('off');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const onOff = (v: boolean) => t(v ? 'flags.on' : 'flags.off');
  const name = t(`flags.feature.${flag.key}`, { defaultValue: flag.key });
  const save = useMutation({
    mutationFn: () =>
      client.admin.flags.set(
        flag.key,
        institutionId,
        value === 'default' ? null : value === 'on',
        reason.trim(),
      ),
    onSuccess: async () => {
      toast({ message: t('flags.saved'), tone: 'success' });
      setReason('');
      await qc.invalidateQueries({ queryKey: ['admin', 'flags'] });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? (err.problem?.detail ?? err.message) : t('errors.networkNotSaved')),
  });

  return (
    <Card aria-label={name}>
      <CardHeader
        title={name}
        description={flag.description ?? undefined}
        actions={<Badge>{t('flags.default', { value: onOff(flag.default) })}</Badge>}
      />
      <CardBody className="flex flex-col gap-4">
        {flag.overrides.length ? (
          <ul className="flex flex-col divide-y divide-line text-sm">
            {flag.overrides.map((o) => (
              <li key={o.institutionId} className="flex justify-between gap-2 py-1.5">
                <span>{pick(lang, o.institutionName, o.institutionNameHi)}</span>
                <Badge tone={o.value ? 'action' : 'neutral'}>{onOff(o.value)}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">{t('flags.noOverrides')}</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('flags.institution')}>
            {({ id }) => (
              <Select id={id} value={institutionId} onChange={(e) => setInstitutionId(e.target.value)}>
                <option value="" />
                {(institutions.data?.items ?? []).map((i) => (
                  <option key={i.id} value={i.id}>
                    {pick(lang, i.name, i.nameHi)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('flags.set')}>
            {({ id }) => (
              <Select id={id} value={value} onChange={(e) => setValue(e.target.value as typeof value)}>
                <option value="on">{t('flags.on')}</option>
                <option value="off">{t('flags.off')}</option>
                <option value="default">{t('flags.useDefault')}</option>
              </Select>
            )}
          </Field>
          <Field
            label={t('masterData.reason')}
            hint={t('masterData.reasonHint')}
            error={error}
            required
            className="sm:col-span-2"
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
        </div>
        <Button
          className="self-start"
          loading={save.isPending}
          disabled={!institutionId || reason.trim().length < 5}
          onClick={() => {
            setError(undefined);
            save.mutate();
          }}
        >
          {t('common.save')}
        </Button>
      </CardBody>
    </Card>
  );
}
