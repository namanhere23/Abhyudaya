import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../lib/session';
import { PageHeader, saveBytes, todayIso } from '../registry/shared';

/** Full data export for the Directorate (FR-INT-06) and, in demo mode only, the demo-data reset (FR-ADM-08). */
export function DataExportPage() {
  const { t } = useTranslation();
  const { client, me, signOut } = useSession();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const exp = useMutation({
    mutationFn: () => client.admin.fullExport(),
    onSuccess: (bytes) => {
      saveBytes(bytes, `khel-pragati-export-${todayIso()}.zip`, 'application/zip');
      toast({ message: t('dataExport.done'), tone: 'success' });
    },
  });
  const reset = useMutation({
    mutationFn: () => client.admin.resetDemo(),
    onSuccess: async () => {
      toast({ message: t('dataExport.demoDone'), tone: 'success' });
      setConfirming(false);
      await signOut();
    },
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('dataExport.title')} intro={t('dataExport.intro')} />
      <Card>
        <CardBody className="flex flex-col items-start gap-3">
          <Button loading={exp.isPending} onClick={() => exp.mutate()}>
            {t('dataExport.download')}
          </Button>
          {exp.isPending && <p className="text-sm text-ink-muted">{t('dataExport.preparing')}</p>}
        </CardBody>
      </Card>
      {me?.demo && (
        <Card>
          <CardHeader title={t('dataExport.demoTitle')} description={t('dataExport.demoIntro')} />
          <CardBody>
            <Button variant="danger" onClick={() => setConfirming(true)}>
              {t('dataExport.demoReset')}
            </Button>
          </CardBody>
        </Card>
      )}
      {confirming && (
        <Dialog
          open
          size="sm"
          onOpenChange={(o) => !o && setConfirming(false)}
          title={t('dataExport.demoConfirm')}
          description={t('dataExport.demoIntro')}
          footer={
            <>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                {t('common.cancel')}
              </Button>
              <Button variant="danger" loading={reset.isPending} onClick={() => reset.mutate()}>
                {t('dataExport.demoReset')}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
