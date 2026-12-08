import { useTranslation } from 'react-i18next';
import { Tabs } from '../../components/ui/Tabs';
import { useSession } from '../../lib/session';
import { useUrlTab } from '../../lib/url-state';
import { PageHeader } from '../registry/shared';
import { ApprovalsTab, ExportsTab } from './ExportsTabs';
import { GenerateTab, MyReportsTab, SchedulesTab } from './ReportsTabs';

/** Report centre (FR-DSH-04, FR-DSH-05): standard PDFs, schedules, exports and export approvals. */
export function ReportsPage() {
  const { t } = useTranslation();
  const { can } = useSession();
  const has = (c: string) => can(c) !== undefined;
  const items = [
    ...(has('reports.generate')
      ? [
          { value: 'generate', label: t('reportCentre.tabs.generate'), content: <GenerateTab /> },
          { value: 'reports', label: t('reportCentre.tabs.reports'), content: <MyReportsTab /> },
          { value: 'schedules', label: t('reportCentre.tabs.schedules'), content: <SchedulesTab /> },
        ]
      : []),
    ...(has('data.export')
      ? [{ value: 'exports', label: t('reportCentre.tabs.exports'), content: <ExportsTab /> }]
      : []),
    ...(has('exports.approve')
      ? [{ value: 'approvals', label: t('reportCentre.tabs.approvals'), content: <ApprovalsTab /> }]
      : []),
  ];
  const tab = useUrlTab(items.map((item) => item.value));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('reportCentre.title')} intro={t('reportCentre.intro')} />
      <Tabs label={t('reportCentre.title')} items={items} {...tab} />
    </div>
  );
}
