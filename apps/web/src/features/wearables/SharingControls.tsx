import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { WearableTimeline } from '@khel/core';
import { useSession } from '../../lib/session';

export function SharingControls({ report, id }: { report: WearableTimeline; id: string }) {
  const { client, me } = useSession(),
    qc = useQueryClient(),
    { t } = useTranslation();
  const change = useMutation({
    mutationFn: (flags: { coach: boolean; regional: boolean }) => client.wearables.share(id, flags),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['wearables', me?.user.id, me?.position.id] }),
  });
  return (
    <fieldset disabled={change.isPending} className="grid gap-2">
      <legend>{t('wearable.manage')}</legend>
      <label>
        <input
          type="checkbox"
          checked={report.coach}
          onChange={(e) => change.mutate({ coach: e.target.checked, regional: report.regional })}
        />{' '}
        {t('wearable.coach')}
      </label>
      {report.source !== 'googleHealth' && (
        <label>
          <input
            type="checkbox"
            checked={report.regional}
            onChange={(e) => change.mutate({ coach: report.coach, regional: e.target.checked })}
          />{' '}
          {t('wearable.regional')}
        </label>
      )}
      {change.isError && <p role="alert">{t('wearable.error')}</p>}
    </fieldset>
  );
}
