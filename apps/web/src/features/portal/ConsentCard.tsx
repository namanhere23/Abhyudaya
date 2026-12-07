import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CONSENT_PURPOSES, type ConsentPurpose } from '@khel/core';
import { ApiError } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Switch } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../lib/session';

/**
 * What the family agreed to, one switch per purpose (FR-ATH-04). Turning one off asks first; it cannot be
 * turned back on here, because giving consent again needs the guardian's verified code at the institution.
 */
export function ConsentCard({
  athleteId,
  purposes,
  effectHours,
}: {
  athleteId: string;
  purposes: ConsentPurpose[];
  effectHours: number;
}) {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState<ConsentPurpose | null>(null);
  const [error, setError] = useState<string>();
  const canWithdraw = can('consent.manage') !== undefined;

  const withdraw = useMutation({
    mutationFn: (p: ConsentPurpose) => client.portal.withdrawConsent(athleteId, [p]),
    onSuccess: async () => {
      toast({ message: t('portal.withdrawn'), tone: 'success' });
      setAsking(null);
      await qc.invalidateQueries({ queryKey: ['portal'] });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? (err.problem?.detail ?? err.message) : t('errors.networkNotSaved')),
  });

  const label = (p: ConsentPurpose) => t(`registry.consent.purpose.${p}`);
  return (
    <Card aria-label={t('portal.consent')}>
      <CardHeader title={t('portal.consent')} description={t('portal.consentIntro')} />
      <CardBody className="flex flex-col gap-3">
        {CONSENT_PURPOSES.map((p) => {
          const inForce = purposes.includes(p);
          if (inForce && canWithdraw)
            return (
              <Switch
                key={p}
                checked
                label={label(p)}
                onCheckedChange={(on) => {
                  if (!on) {
                    setError(undefined);
                    setAsking(p);
                  }
                }}
              />
            );
          return (
            <div key={p} className="flex items-center justify-between gap-3 text-sm">
              <span>{label(p)}</span>
              <Badge tone={inForce ? 'action' : 'neutral'}>
                {inForce ? t('registry.consent.inForce') : t('registry.consent.status.withdrawn')}
              </Badge>
            </div>
          );
        })}
      </CardBody>
      {asking && (
        <Dialog
          open
          size="sm"
          onOpenChange={(o) => !o && setAsking(null)}
          title={t('portal.withdrawTitle', { purpose: label(asking) })}
          description={t('portal.withdrawBody', { hours: effectHours })}
          footer={
            <>
              <Button variant="secondary" onClick={() => setAsking(null)}>
                {t('common.cancel')}
              </Button>
              <Button variant="danger" loading={withdraw.isPending} onClick={() => withdraw.mutate(asking)}>
                {t('portal.withdraw')}
              </Button>
            </>
          }
        >
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </Dialog>
      )}
    </Card>
  );
}
