import { useTranslation } from 'react-i18next';
import type { StationView, TestDefinition } from '@khel/api-client';
import { pick, useLang } from '../registry/shared';
import { fmtValue, useTestName } from './shared';

/** Everyone × every test of the day before submitting: what is done, missing, or held for verification. */
export function ReviewGrid({ station, tests }: { station: StationView; tests: TestDefinition[] }) {
  const { t } = useTranslation();
  const lang = useLang();
  const testName = useTestName();
  const battery = new Map(station.batteries.map((b) => [b.id, new Set(b.tests)]));
  return (
    <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
      <table className="w-full text-sm">
        <caption className="sr-only">{t('assessment.review.title')}</caption>
        <thead className="bg-sunken text-xs text-ink-muted">
          <tr>
            <th scope="col" className="sticky left-0 bg-sunken px-3 py-2 text-start font-medium">
              {t('assessment.station.queue')}
            </th>
            {tests.map((x) => (
              <th key={x.testCode} scope="col" className="px-3 py-2 text-end font-medium">
                {testName(x)}
                <span className="block font-normal">{x.unit}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {station.athletes.map((a) => (
            <tr key={a.id}>
              <th scope="row" className="sticky left-0 bg-surface px-3 py-2 text-start font-medium">
                {pick(lang, a.nameEn, a.nameHi)}
                <span className="block text-xs font-normal text-ink-muted tabular">{a.humanId}</span>
              </th>
              {tests.map((x) => {
                const r = a.results[x.testCode];
                const takes = a.batteryId ? battery.get(a.batteryId)?.has(x.testCode) : false;
                return (
                  <td key={x.testCode} className="px-3 py-2 text-end tabular">
                    {!takes ? (
                      <span className="text-ink-subtle" title={t('assessment.review.notInBattery')}>
                        ·
                      </span>
                    ) : !r ? (
                      <span className="text-ink-muted">{t('assessment.review.missing')}</span>
                    ) : r.value === null ? (
                      t(`assessment.station.resultStatus.${r.status}`)
                    ) : (
                      <>
                        {fmtValue(r.value, x.decimals)}
                        {r.method === 'hand_timed' && (
                          <span
                            className="text-ink-muted"
                            role="img"
                            aria-label={t('assessment.method.hand_timed')}
                          >
                            {' '}
                            ⏱
                          </span>
                        )}
                        {r.exceptional && r.verification !== 'verified' && (
                          <span className="block text-xs text-ink-muted">{t('assessment.review.held')}</span>
                        )}
                      </>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
