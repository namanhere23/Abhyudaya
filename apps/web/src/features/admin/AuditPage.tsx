import { useEffect, useState } from 'react';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AuditQuery } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { Field, Input } from '../../components/ui/fields';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { dateParam, textParam, useUrlState } from '../../lib/url-state';
import { PageHeader } from '../registry/shared';

const PAGE = 50;
const auditFilters = {
  action: textParam(/^[\w.:-]*$/),
  objectType: textParam(/^[\w.-]*$/),
  from: dateParam,
  to: dateParam,
};

/** The audit log (FR-ADM-04): search by action, object and date; check that the hash chain is intact. */
export function AuditPage() {
  const { t } = useTranslation();
  const { client } = useSession();
  const { values, setValues } = useUrlState(auditFilters);
  const { action, objectType, from, to } = values;
  const filters: AuditQuery = {
    action: action || undefined,
    objectType: objectType || undefined,
    from: from || undefined,
    to: to || undefined,
  };
  const [draft, setDraft] = useState<AuditQuery>(filters);
  useEffect(() => setDraft({ action, objectType, from, to }), [action, objectType, from, to]);
  const events = useInfiniteQuery({
    queryKey: ['admin', 'audit', filters],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => client.admin.audit.search({ ...filters, beforeSeq: pageParam, limit: PAGE }),
    getNextPageParam: (last) => (last.length === PAGE ? last.at(-1)!.seq : undefined),
  });
  const verify = useMutation({ mutationFn: () => client.admin.audit.verify() });
  const rows = events.data?.pages.flat() ?? [];
  const set = (k: keyof AuditQuery) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => ({ ...d, [k]: e.target.value || undefined }));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('audit.title')}
        intro={t('audit.intro')}
        actions={
          <Button variant="secondary" loading={verify.isPending} onClick={() => verify.mutate()}>
            {t('audit.verify')}
          </Button>
        }
      />
      {verify.data && (
        <p role="status" className={verify.data.ok ? 'text-sm text-ink' : 'text-sm font-medium text-danger'}>
          {verify.data.ok
            ? t('audit.verifyOk', { count: verify.data.checked })
            : t('audit.verifyBroken', { seq: verify.data.brokenAtSeq, reason: verify.data.reason ?? '' })}
        </p>
      )}
      {verify.isError && <ErrorState error={verify.error} onRetry={() => verify.mutate()} />}
      <form
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault();
          setValues({
            action: draft.action ?? '',
            objectType: draft.objectType ?? '',
            from: draft.from ?? '',
            to: draft.to ?? '',
          });
        }}
      >
        <Field label={t('audit.action')}>
          {({ id }) => (
            <Input
              id={id}
              value={draft.action ?? ''}
              maxLength={80}
              pattern="[A-Za-z0-9_.:]*(?:-[A-Za-z0-9_.:]*)*"
              onChange={set('action')}
            />
          )}
        </Field>
        <Field label={t('audit.objectType')}>
          {({ id }) => (
            <Input
              id={id}
              value={draft.objectType ?? ''}
              maxLength={80}
              pattern="[A-Za-z0-9_.]*(?:-[A-Za-z0-9_.]*)*"
              onChange={set('objectType')}
            />
          )}
        </Field>
        <Field label={t('audit.from')}>
          {({ id }) => <Input id={id} type="date" value={draft.from ?? ''} onChange={set('from')} />}
        </Field>
        <Field label={t('audit.to')}>
          {({ id }) => <Input id={id} type="date" value={draft.to ?? ''} onChange={set('to')} />}
        </Field>
        <Button type="submit" className="self-end">
          {t('common.search')}
        </Button>
      </form>
      {events.isPending ? (
        <Skeleton className="h-80" />
      ) : events.isError ? (
        <ErrorState error={events.error} onRetry={() => void events.refetch()} />
      ) : !rows.length ? (
        <EmptyState>{t('audit.empty')}</EmptyState>
      ) : (
        <Card>
          <CardBody className="overflow-x-auto p-0 sm:p-0">
            <table className="w-full text-sm">
              <caption className="sr-only">{t('audit.title')}</caption>
              <thead className="border-b border-line text-ink-muted">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t('audit.when')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('audit.actor')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('audit.action')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('audit.objectType')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('audit.details')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((e) => (
                  <tr key={e.seq} className="align-top">
                    <td className="px-3 py-2 whitespace-nowrap tabular">{fmtDateTime(e.at)}</td>
                    <td className="px-3 py-2">
                      {e.actorName ?? '—'}
                      {e.actorRole && (
                        <span className="block text-xs text-ink-muted">{t(`roles.${e.actorRole}`)}</span>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{e.action}</td>
                    <td className="px-3 py-2">
                      {e.objectType}
                      {e.objectId && (
                        <span className="block font-mono text-xs break-all text-ink-muted">{e.objectId}</span>
                      )}
                    </td>
                    <td className="max-w-[40ch] px-3 py-2">
                      {e.details !== null && e.details !== undefined && (
                        <code className="line-clamp-3 text-xs break-all">{JSON.stringify(e.details)}</code>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}
      {events.hasNextPage && (
        <Button
          variant="secondary"
          className="self-center"
          loading={events.isFetchingNextPage}
          onClick={() => void events.fetchNextPage()}
        >
          {t('audit.more')}
        </Button>
      )}
    </div>
  );
}
