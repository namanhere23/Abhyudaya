import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { formatDateIST } from '@khel/core';
import { useSession } from '../../lib/session';

export function SleepComparison({ id, date }: { id: string; date: string }) {
  const { client, me } = useSession(),
    { t } = useTranslation(),
    L = (key: string) => t('wearable.' + key);
  const result = useQuery({
    queryKey: ['wearables', me?.user.id, me?.position.id, id, date, 'sleep'],
    queryFn: () => client.wearables.sleep(id, date),
    gcTime: 0,
    retry: false,
  });
  return (
    <section className="grid gap-2 rounded-xl border p-4">
      <h2 className="font-semibold">{L('sleepTests')}</h2>
      {result.isError ? (
        <p role="alert">{L('error')}</p>
      ) : !result.data?.length ? (
        <p>{L(result.isPending ? 'loading' : 'moreTests')}</p>
      ) : (
        result.data.map((g) => (
          <details key={g.version + g.method + g.unit}>
            <summary>
              {g.code} · {g.method} ·{' '}
              {t('wearable.pairCount', { paired: g.pairs.length, tests: g.tests, weeks: g.weeks })}
            </summary>
            <p>
              {g.coefficient === null
                ? L('moreTests')
                : t('wearable.association', {
                    value: g.coefficient.toFixed(2),
                    low: g.sensitivity?.[0]?.toFixed(2),
                    high: g.sensitivity?.[1]?.toFixed(2),
                  })}
            </p>
            <table>
              <thead>
                <tr>
                  <th>{L('date')}</th>
                  <th>{L('priorSleep')}</th>
                  <th>
                    {g.code} ({g.unit})
                  </th>
                </tr>
              </thead>
              <tbody>
                {g.pairs.map((p, i) => (
                  <tr key={i}>
                    <td>{formatDateIST(p.date)}</td>
                    <td>{p.sleep}</td>
                    <td>{p.mark}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ))
      )}
    </section>
  );
}
