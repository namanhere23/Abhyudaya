import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DqIssue, DqIssueQuery } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Select } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { Tabs } from '../../components/ui/Tabs';
import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate, fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { enumParam, useUrlState, useUrlTab } from '../../lib/url-state';
import { PageHeader } from '../registry/shared';
import { ActionDialog } from './ActionDialog';

const KINDS = ['digit_preference', 'identical_values', 'implausible_improvement'];
const PAGE = 50;
const issueFilters = {
  status: enumParam(['', 'open', 'resolved', 'dismissed'] as const, 'open'),
  kind: enumParam(['', ...KINDS], ''),
  severity: enumParam(['', 'high', 'medium', 'low'] as const, ''),
};
const DETAIL_KEYS = [
  'testCode',
  'value',
  'share',
  'n',
  'previous',
  'days',
  'typicalErrors',
  'pValue',
] as const;
const DETAIL_LABEL: Record<(typeof DETAIL_KEYS)[number], string> = {
  testCode: 'test',
  value: 'value',
  share: 'share',
  n: 'n',
  previous: 'previous',
  days: 'days',
  typicalErrors: 'typicalErrors',
  pValue: 'pValue',
};

/** Data-quality workbench (P17): issues raised by the checks, the verification queues and DQ scores. */
export function DataQualityPage() {
  const { t } = useTranslation();
  const tab = useUrlTab(['issues', 'verification', 'scores']);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('dq.title')} intro={t('dq.intro')} />
      <Tabs
        {...tab}
        label={t('dq.title')}
        items={[
          { value: 'issues', label: t('dq.tabs.issues'), content: <Issues /> },
          { value: 'verification', label: t('dq.tabs.verification'), content: <Verification /> },
          { value: 'scores', label: t('dq.tabs.scores'), content: <Scores /> },
        ]}
      />
    </div>
  );
}

function detailValue(k: string, v: unknown): string {
  if (typeof v !== 'number') return String(v);
  if (k === 'share') return `${Math.round(v * 100)}%`;
  if (k === 'pValue') return v < 0.001 ? '< 0.001' : v.toFixed(3);
  return fmtNumber(v, Number.isInteger(v) ? 0 : Number.isInteger(v * 10) ? 1 : 2);
}

function Issues() {
  const { t } = useTranslation();
  const { client } = useSession();
  const { values, setValues } = useUrlState(issueFilters);
  const filters: DqIssueQuery = {
    status: values.status || undefined,
    kind: values.kind || undefined,
    severity: values.severity || undefined,
  };
  const filterKey = JSON.stringify(filters);
  const [pagination, setPagination] = useState({ key: filterKey, limit: PAGE });
  const limit = pagination.key === filterKey ? pagination.limit : PAGE;
  const [acting, setActing] = useState<DqIssue | null>(null);
  const q = useQuery({
    queryKey: ['dq', 'issues', filters, limit],
    queryFn: () => client.dashboards.dataQuality.issues({ ...filters, limit }),
    placeholderData: keepPreviousData,
  });
  const set = (k: keyof typeof issueFilters, v: string) => {
    setValues({ [k]: v });
  };
  return (
    <div className="flex flex-col gap-4 pt-4">
      <ResultBreakdown
        title={t('pageHighlights.checks')}
        labels={q.data?.items.map((issue) => t(`dq.severity.${issue.severity}`))}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('dq.filter.status')}>
          {({ id }) => (
            <Select id={id} value={filters.status ?? ''} onChange={(e) => set('status', e.target.value)}>
              <option value="">{t('dq.filter.all')}</option>
              {(['open', 'resolved', 'dismissed'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`dq.status.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('dq.filter.kind')}>
          {({ id }) => (
            <Select id={id} value={filters.kind ?? ''} onChange={(e) => set('kind', e.target.value)}>
              <option value="">{t('dq.filter.all')}</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`dq.kind.${k}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('dq.filter.severity')}>
          {({ id }) => (
            <Select id={id} value={filters.severity ?? ''} onChange={(e) => set('severity', e.target.value)}>
              <option value="">{t('dq.filter.all')}</option>
              {(['high', 'medium', 'low'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`dq.severity.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {q.isPending ? (
        <Skeleton className="h-48" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.items.length ? (
        <EmptyState title={t('dq.empty')} />
      ) : (
        <>
          {q.data.total !== null && (
            <p className="text-sm text-ink-muted">{t('dq.total', { count: q.data.total })}</p>
          )}
          <ul className="flex flex-col gap-3">
            {q.data.items.map((i) => (
              <li key={i.id}>
                <IssueCard issue={i} onAct={() => setActing(i)} />
              </li>
            ))}
          </ul>
          {q.data.total !== null && q.data.items.length < q.data.total && (
            <Button
              variant="secondary"
              className="self-center"
              onClick={() => setPagination({ key: filterKey, limit: limit + PAGE })}
            >
              {t('dq.more')}
            </Button>
          )}
        </>
      )}
      <ActionDialog issue={acting} onClose={() => setActing(null)} />
    </div>
  );
}

function IssueCard({ issue, onAct }: { issue: DqIssue; onAct: () => void }) {
  const { t } = useTranslation();
  const details = DETAIL_KEYS.filter((k) => issue.details[k] !== undefined && issue.details[k] !== null);
  return (
    <Card aria-label={`${t(`dq.kind.${issue.kind}`)}: ${issue.institutionName ?? ''}`}>
      <CardBody className="flex flex-col gap-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-semibold">{t(`dq.kind.${issue.kind}`)}</h3>
            <p className="text-sm text-ink-muted">
              {[issue.institutionName, issue.districtName].filter(Boolean).join(', ')}
              {issue.athleteId && (
                <>
                  {' · '}
                  <Link className="text-action hover:underline" to={`/athletes/${issue.athleteId}`}>
                    {issue.athleteName ?? t('dq.detail.athlete')}
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={issue.severity === 'high' ? 'action' : 'neutral'}>
              {t(`dq.severity.${issue.severity}`)}
            </Badge>
            <Badge>{t(`dq.status.${issue.status}`)}</Badge>
          </div>
        </div>
        <p className="max-w-[70ch] text-sm text-ink-muted">{t(`dq.kindHelp.${issue.kind}`)}</p>
        {details.length > 0 && (
          <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {details.map((k) => (
              <div key={k} className="flex gap-1.5">
                <dt className="text-ink-muted">{t(`dq.detail.${DETAIL_LABEL[k]}`)}:</dt>
                <dd className="tabular">{detailValue(k, issue.details[k])}</dd>
              </div>
            ))}
          </dl>
        )}
        {issue.resolution && (
          <p className="text-sm">
            {t('dq.outcome', { outcome: t(`dq.action.${issue.resolution}`) })}
            {issue.resolutionNote && <span className="text-ink-muted"> — {issue.resolutionNote}</span>}
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-ink-muted">{fmtDate(issue.updatedAt)}</span>
          {issue.status === 'open' && (
            <Button size="sm" onClick={onAct}>
              {t('dq.act')}
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

function Verification() {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const summary = useQuery({
    queryKey: ['dashboards', 'summary', null, null, null],
    queryFn: () => client.dashboards.summary({}),
    enabled: can('dashboards.view') !== undefined,
  });
  const backlog = summary.data?.kpis.find((k) => k.code === 'verification_backlog')?.value;
  const queues = [
    {
      to: '/assessments/verification',
      label: t('dq.verification.assessments'),
      cap: ['results.verify', 'results.enter'],
    },
    { to: '/competitions/verification', label: t('dq.verification.competitions'), cap: ['results.verify'] },
  ].filter((x) => x.cap.some((c) => can(c) !== undefined));
  return (
    <div className="flex flex-col gap-3 pt-4">
      <p className="text-sm text-ink-muted">{t('dq.verification.intro')}</p>
      {backlog !== undefined && backlog !== null && (
        <p className="text-sm font-medium">{t('dq.verification.backlog', { count: backlog })}</p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {queues.map((x) => (
          <li key={x.to}>
            <Card>
              <CardHeader
                title={x.label}
                actions={
                  <Link className="text-sm font-medium text-action hover:underline" to={x.to}>
                    {t('dq.verification.open')}
                  </Link>
                }
              />
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Scores() {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['dq', 'scores'],
    queryFn: () => client.dashboards.dataQuality.scores({ history: 6 }),
  });
  const rows = useMemo(() => [...(q.data?.institutions ?? [])].sort((a, b) => a.score - b.score), [q.data]);
  if (q.isPending) return <Skeleton className="mt-4 h-48" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  if (!rows.length) return <EmptyState className="mt-4" title={t('dq.scores.empty')} />;
  return (
    <Card className="mt-4">
      <CardHeader
        title={t('dq.scores.title')}
        description={`${t('dq.scores.mean')}: ${fmtNumber(q.data.mean, 1)}`}
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">{t('dq.scores.title')}</caption>
          <thead>
            <tr className="border-b border-line text-left text-ink-muted">
              <th className="px-4 py-2 font-medium">{t('dq.scores.institution')}</th>
              <th className="px-2 py-2 font-medium">{t('dq.scores.district')}</th>
              <th className="px-2 py-2 text-right font-medium">{t('dq.scores.score')}</th>
              <th className="px-2 py-2 font-medium">{t('dq.scores.period')}</th>
              <th className="px-4 py-2 font-medium">{t('dq.scores.history')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.institutionId} className="border-b border-line">
                <td className="px-4 py-2 font-medium">{r.name}</td>
                <td className="px-2 py-2">{r.districtName}</td>
                <td className="px-2 py-2 text-right tabular">{fmtNumber(r.score, 1)}</td>
                <td className="px-2 py-2 tabular">{fmtDate(r.periodEnd)}</td>
                <td className="px-4 py-2 tabular text-ink-muted">
                  {r.history.map((h) => fmtNumber(h.score, 0)).join(' → ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
