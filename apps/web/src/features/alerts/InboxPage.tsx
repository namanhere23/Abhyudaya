import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { sortCaseInbox } from '@khel/core';
import { Card } from '../../components/ui/Card';
import { Checkbox, Field, Select } from '../../components/ui/fields';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { cn } from '../../lib/cn';
import { useSession } from '../../lib/session';
import { enumParam, textParam, useUrlState } from '../../lib/url-state';
import { PageHeader, pick, useLang } from '../registry/shared';
import { CasePanel } from './CasePanel';
import { CaseStateBadge, Deadline, subjectName } from './shared';

/** Open cases: overdue first, then the soonest deadline (shared with the phone). */
export const sortInbox = sortCaseInbox;

const inboxFilters = {
  state: enumParam(['open', 'closed'] as const, 'open'),
  type: textParam(/^[a-zA-Z0-9_-]*$/),
  mine: enumParam(['', '1'] as const, ''),
};

/** The case inbox (PRD S9): a list on the left and the chosen case beside it (alone on a phone). */
export function InboxPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const { id } = useParams();
  const { values, setValues, search } = useUrlState(inboxFilters);
  const { state, type } = values;
  const mine = values.mine === '1';
  const q = useQuery({
    queryKey: ['alerts', 'cases', state, type, mine],
    queryFn: () => client.alerts.cases.list({ state, type: type || undefined, mine: mine || undefined }),
  });
  const rows = q.data ? (state === 'open' ? sortInbox(q.data) : q.data) : [];
  const types = [
    ...new Map((q.data ?? []).map((c) => [c.type, pick(lang, c.typeName ?? c.type, c.typeNameHi)])),
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('alerts.title')} intro={t('alerts.intro')} />
      <ResultBreakdown title={t('pageHighlights.byPriority')} labels={rows.map((c) => t(`alerts.severity.${c.severity}`))} />
      <div className="flex flex-wrap items-end gap-3" role="group" aria-label={t('common.filters')}>
        <Field label={t('alerts.filters.state')}>
          {({ id: fid }) => (
            <Select
              id={fid}
              value={state}
              onChange={(e) => setValues({ state: e.target.value as 'open' | 'closed' })}
            >
              <option value="open">{t('alerts.filters.open')}</option>
              <option value="closed">{t('alerts.filters.closed')}</option>
            </Select>
          )}
        </Field>
        <Field label={t('alerts.filters.type')}>
          {({ id: fid }) => (
            <Select id={fid} value={type} onChange={(e) => setValues({ type: e.target.value })}>
              <option value="">{t('alerts.filters.allTypes')}</option>
              {type && !types.some(([code]) => code === type) && <option value={type}>{type}</option>}
              {types.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="pb-2">
          <Checkbox
            label={t('alerts.filters.mine')}
            checked={mine}
            onCheckedChange={(on) => setValues({ mine: on ? '1' : '' })}
          />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section aria-label={t('alerts.title')} className={cn(id && 'hidden lg:block')}>
          {q.isPending ? (
            <Skeleton className="h-64" />
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => void q.refetch()} />
          ) : !rows.length ? (
            <EmptyState>{state === 'open' ? t('alerts.empty') : t('alerts.emptyClosed')}</EmptyState>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="case-list">
              {rows.map((c) => (
                <li key={c.id}>
                  <Link
                    to={`/alerts/${c.id}${search}`}
                    aria-current={c.id === id ? 'true' : undefined}
                    className={cn(
                      'block rounded-[var(--radius-card)] border border-line bg-surface px-4 py-3 hover:bg-sunken',
                      c.id === id && 'border-action',
                    )}
                  >
                    <span className="flex flex-wrap items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block font-medium text-ink">{subjectName(c, lang)}</span>
                        <span className="block text-sm text-ink-muted">
                          {pick(lang, c.typeName ?? c.type, c.typeNameHi)}
                        </span>
                      </span>
                      <CaseStateBadge state={c.state} />
                    </span>
                    <span className="mt-1 flex flex-wrap justify-between gap-2">
                      <Deadline c={c} />
                      {c.repeats > 0 && (
                        <span className="text-xs text-ink-muted">
                          {t('alerts.repeats', { count: c.repeats })}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-label={t('alerts.why')}>
          {id ? (
            <>
              <Link to={`/alerts${search}`} className="mb-2 inline-block text-sm text-action lg:hidden">
                {t('common.back')}
              </Link>
              <CasePanel id={id} />
            </>
          ) : (
            <Card className="hidden px-4 py-10 text-center text-sm text-ink-muted lg:block">
              {t('alerts.pickCase')}
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}
