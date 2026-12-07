import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CoachRequestStatus } from '@khel/api-client';
import { SelectField } from '../registry/form';
import { PageHeader } from '../registry/shared';
import { RequestList } from './requests';

/** Coach requests: a district officer's queue to decide, or a coach's own requests. */
export function CoachRequestsPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<CoachRequestStatus | ''>('submitted');
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('coaching.requests.title')} />
      <div className="flex flex-wrap items-end gap-3" role="group" aria-label={t('common.filters')}>
        <SelectField
          label={t('coaching.requests.filter')}
          value={status}
          onChange={(v) => setStatus(v as CoachRequestStatus | '')}
          placeholder={t('coaching.requests.all')}
          options={(['submitted', 'approved', 'rejected'] as const).map((s) => ({
            value: s,
            label: t(`coaching.request.status.${s}`),
          }))}
        />
      </div>
      <RequestList status={status || undefined} />
    </div>
  );
}
