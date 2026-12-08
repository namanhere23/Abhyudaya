import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { TestDefinition } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';
import { TestVersionDialog } from './TestVersionDialog';
import { useTestLibrary, useTestName } from './shared';

/** The test library (FR-ASM-01): protocols, scoring rules and plausible ranges, versioned; and the batteries. */
export function TestLibraryPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const testName = useTestName();
  const { client, can } = useSession();
  const tests = useTestLibrary();
  const batteries = useQuery({
    queryKey: ['assessment', 'batteries'],
    queryFn: () => client.assessment.batteries(),
  });
  const [open, setOpen] = useState<TestDefinition | null>(null);
  const editor = can('tests.manage') !== undefined;
  const byCode = new Map((tests.data ?? []).map((x) => [x.testCode, x]));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('assessment.library.title')} intro={t('assessment.library.intro')} />
      <ResultBreakdown
        title={t('pageHighlights.scoring')}
        labels={tests.data?.map((test) => t(`assessment.station.rule.${test.scoringRule}`))}
      />
      {tests.isPending ? (
        <Skeleton className="h-64" />
      ) : tests.isError ? (
        <ErrorState error={tests.error} onRetry={() => void tests.refetch()} />
      ) : !tests.data.length ? (
        <EmptyState>{t('mobile.tests.empty')}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
          <table className="w-full text-sm">
            <thead className="bg-sunken text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.station.test')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.library.quality')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.library.attempts')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('assessment.library.typicalError')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('assessment.library.versions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {tests.data.map((x) => (
                <tr key={x.id} className="hover:bg-sunken">
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      className="text-start font-medium underline"
                      onClick={() => setOpen(x)}
                    >
                      {testName(x)}
                    </button>
                    <span className="block text-xs text-ink-muted">
                      {x.unit},{' '}
                      {x.direction === 'lower'
                        ? t('assessment.station.lowerBetter')
                        : t('assessment.station.higherBetter')}
                    </span>
                  </td>
                  <td className="px-3 py-2">{x.quality}</td>
                  <td className="px-3 py-2">
                    {t('assessment.station.attempts', { count: x.attempts })}
                    <span className="block text-xs text-ink-muted">
                      {t(`assessment.station.rule.${x.scoringRule}`)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-end tabular">
                    {x.typicalError} {x.unit}
                  </td>
                  <td className="px-3 py-2">
                    <Badge>{t('assessment.library.version', { n: x.version })}</Badge>
                    <span className="block text-xs text-ink-muted">
                      {t('assessment.library.from', { date: fmtDate(x.validFrom) })}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Card>
        <CardHeader title={t('assessment.library.batteries')} />
        <CardBody>
          {batteries.isPending ? (
            <Skeleton className="h-32" />
          ) : batteries.isError ? (
            <ErrorState error={batteries.error} onRetry={() => void batteries.refetch()} />
          ) : (
            <ul className="grid gap-3 md:grid-cols-2">
              {batteries.data.map((b) => (
                <li key={b.id} className="rounded-[var(--radius-input)] border border-line p-3">
                  <p className="font-medium">{pick(lang, b.nameEn, b.nameHi)}</p>
                  <p className="text-sm text-ink-muted">
                    {b.sportName ? pick(lang, b.sportName, b.sportNameHi) : t('assessment.library.allSports')}
                    , {t('assessment.library.ages', { min: b.ageMin, max: b.ageMax })}
                  </p>
                  <p className="mt-1 text-sm">
                    {b.tests.map((c) => testName(byCode.get(c)) || c).join(', ')}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {open && <TestVersionDialog code={open.testCode} editor={editor} onClose={() => setOpen(null)} />}
    </div>
  );
}
