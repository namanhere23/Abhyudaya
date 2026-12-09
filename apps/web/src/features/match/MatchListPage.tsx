import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { courtName, fmtClock, MatchStatusBadge, useMatchSetup } from './shared';

/** Match analyses the reader made, and confirmed ones of athletes in their scope (P25). */
export function MatchListPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const navigate = useNavigate();
  const setup = useMatchSetup();
  const q = useQuery({ queryKey: ['match', 'list'], queryFn: () => client.match.list() });
  const canCapture = can('video.capture') !== undefined;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('match.title')}
        intro={t('match.intro')}
        actions={
          canCapture && (
            <Button onClick={() => void navigate('/match-analysis/new')}>{t('match.new.action')}</Button>
          )
        }
      />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{canCapture ? t('match.emptyCapture') : t('match.empty')}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
          <table className="w-full text-sm">
            <thead className="bg-sunken text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('match.cols.match')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('match.cols.court')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('match.cols.athletes')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('match.cols.length')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('match.cols.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.map((m) => (
                <tr key={m.id} className="hover:bg-sunken">
                  <td className="px-3 py-2">
                    <Link className="font-medium underline" to={`/match-analysis/${m.id}`}>
                      {m.title}
                    </Link>
                    <span className="block text-xs text-ink-muted">
                      {fmtDate(m.recordedOn ?? m.createdAt)}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    {courtName(lang, setup.data?.courts[m.courtCode], m.courtCode)}
                  </td>
                  <td className="px-3 py-2">
                    {m.athletes.length
                      ? m.athletes.map((a) => pick(lang, a.name, a.nameHi)).join(', ')
                      : t('match.players.count', { count: m.players })}
                  </td>
                  <td className="px-3 py-2 text-end tabular">{fmtClock(m.durationS)}</td>
                  <td className="px-3 py-2">
                    <MatchStatusBadge status={m.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
