import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CONSENT_PURPOSES, type ConsentPurpose } from '@khel/core';
import { ApiError, type DprRequest } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Checkbox, Field, Select, Textarea } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { Tabs } from '../../components/ui/Tabs';
import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';
import { DueText } from './GrievancesPage';

/** Data-principal requests with their deadlines, and the consent registry (FR-ADM-07, FR-REG-05). */
export function PrivacyPage() {
  const { t } = useTranslation();
  const { can } = useSession();
  const items = [
    ...(can('dpr.handle') !== undefined
      ? [{ value: 'requests', label: t('privacy.tabs.requests'), content: <Requests /> }]
      : []),
    ...(can('consent.manage') !== undefined
      ? [{ value: 'consents', label: t('privacy.tabs.consents'), content: <Consents /> }]
      : []),
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('privacy.title')} intro={t('privacy.intro')} />
      <Tabs label={t('privacy.title')} items={items} />
    </div>
  );
}

function Requests() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const [status, setStatus] = useState<'open' | 'closed'>('open');
  const [closing, setClosing] = useState<DprRequest | null>(null);
  const list = useQuery({
    queryKey: ['privacy', 'requests', status],
    queryFn: () => client.governance.requests.list({ status }),
  });
  return (
    <div className="flex flex-col gap-3 pt-4">
      <ResultBreakdown
        title={t('pageHighlights.requests')}
        labels={list.data?.map((request) => t(`privacy.kindLabel.${request.kind}`))}
      />
      <Field label={t('grievance.show')} className="max-w-xs">
        {({ id }) => (
          <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="open">{t('privacy.statusLabel.open')}</option>
            <option value="closed">
              {t('privacy.statusLabel.completed')} / {t('privacy.statusLabel.refused')}
            </option>
          </Select>
        )}
      </Field>
      {list.isPending ? (
        <Skeleton className="h-60" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState>{t('privacy.empty')}</EmptyState>
      ) : (
        list.data.map((r) => (
          <Card key={r.id} aria-label={r.ref}>
            <CardHeader
              title={`${r.ref} · ${t(`privacy.kindLabel.${r.kind}`)}`}
              description={`${t('privacy.requester')}: ${r.requesterName} · ${fmtDate(r.createdAt)}`}
              actions={
                <>
                  <Badge tone={r.status === 'open' ? 'insight' : 'neutral'}>
                    {t(`privacy.statusLabel.${r.status}`)}
                  </Badge>
                  {r.status === 'open' && (
                    <Button size="sm" onClick={() => setClosing(r)}>
                      {t('privacy.close')}
                    </Button>
                  )}
                </>
              }
            />
            <CardBody className="flex flex-col gap-2 text-sm">
              {r.athlete && (
                <p>
                  {t('privacy.athlete')}: {pick(lang, r.athlete.nameEn, r.athlete.nameHi)}{' '}
                  <span className="text-ink-muted tabular">{r.athlete.humanId}</span>
                </p>
              )}
              {r.details && <p className="whitespace-pre-line">{r.details}</p>}
              {r.status === 'open' && <DueText dueAt={r.dueAt} daysLeft={r.daysLeft} overdue={r.overdue} />}
              {r.response && <p className="text-ink-muted">{r.response}</p>}
            </CardBody>
          </Card>
        ))
      )}
      {closing && <CloseDialog r={closing} onClose={() => setClosing(null)} />}
    </div>
  );
}

function CloseDialog({ r, onClose }: { r: DprRequest; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [outcome, setOutcome] = useState<'completed' | 'refused'>('completed');
  const [response, setResponse] = useState('');
  const [error, setError] = useState<string>();
  const close = useMutation({
    mutationFn: () => client.governance.requests.close(r.id, { outcome, response: response.trim() }),
    onSuccess: async () => {
      toast({ message: t('privacy.closed'), tone: 'success' });
      await qc.invalidateQueries({ queryKey: ['privacy', 'requests'] });
      onClose();
    },
    onError: (err) =>
      setError(err instanceof ApiError ? (err.problem?.detail ?? err.message) : t('errors.networkNotSaved')),
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('privacy.closeTitle', { ref: r.ref })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={close.isPending}
            disabled={response.trim().length < 5}
            onClick={() => close.mutate()}
          >
            {t('privacy.close')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('privacy.outcome')}>
          {({ id }) => (
            <Select id={id} value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)}>
              <option value="completed">{t('privacy.statusLabel.completed')}</option>
              <option value="refused">{t('privacy.statusLabel.refused')}</option>
            </Select>
          )}
        </Field>
        <Field label={t('privacy.response')} error={error} required>
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              rows={4}
              value={response}
              onChange={(e) => setResponse(e.target.value)}
            />
          )}
        </Field>
      </div>
    </Dialog>
  );
}

function Consents() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const [purpose, setPurpose] = useState<ConsentPurpose | ''>('');
  const [withdrawn, setWithdrawn] = useState(false);
  const list = useQuery({
    queryKey: ['privacy', 'consents', purpose, withdrawn],
    queryFn: () =>
      client.governance.consents({ purpose: purpose || undefined, withdrawn: withdrawn || undefined }),
  });
  const label = (p: string) => t(`registry.consent.purpose.${p}`);
  return (
    <div className="flex flex-col gap-3 pt-4">
      <div className="flex flex-wrap items-end gap-4">
        <Field label={t('privacy.consents.purpose')} className="min-w-60">
          {({ id }) => (
            <Select
              id={id}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value as ConsentPurpose | '')}
            >
              <option value="">{t('common.all')}</option>
              {CONSENT_PURPOSES.map((p) => (
                <option key={p} value={p}>
                  {label(p)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Checkbox
          checked={withdrawn}
          onCheckedChange={setWithdrawn}
          label={t('privacy.consents.withdrawnOnly')}
        />
      </div>
      {list.isPending ? (
        <Skeleton className="h-60" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : !list.data.length ? (
        <EmptyState>{t('privacy.consents.empty')}</EmptyState>
      ) : (
        <Card>
          <CardBody className="overflow-x-auto p-0 sm:p-0">
            <table className="w-full text-sm">
              <caption className="sr-only">{t('privacy.tabs.consents')}</caption>
              <thead className="border-b border-line text-ink-muted">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t('privacy.athlete')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('privacy.consents.purpose')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('privacy.consents.given')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('privacy.consents.guardian')}</th>
                  <th className="px-3 py-2 text-start font-medium">{t('privacy.consents.notice')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.data.map((c) => (
                  <tr key={c.id} className="align-top">
                    <td className="px-3 py-2">
                      {pick(lang, c.nameEn, c.nameHi)}
                      <span className="block text-xs text-ink-muted tabular">{c.humanId}</span>
                    </td>
                    <td className="px-3 py-2">
                      {c.purposes.map(label).join(', ')}
                      {c.withdrawnPurposes.length > 0 && (
                        <span className="block text-xs text-danger">
                          {t('registry.consent.withdrawnList', {
                            list: c.withdrawnPurposes.map(label).join(', '),
                          })}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap tabular">
                      {fmtDate(c.givenAt)}
                      {c.withdrawnAt && (
                        <span className="block text-xs text-ink-muted">
                          {t('privacy.consents.withdrawnAt')}: {fmtDate(c.withdrawnAt)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">{c.guardianName ?? '—'}</td>
                    <td className="px-3 py-2 tabular">{c.noticeVersion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
