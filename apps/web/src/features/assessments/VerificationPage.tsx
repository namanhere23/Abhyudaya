import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { EVIDENCE_MAX_BYTES } from '@khel/core';
import type { HeldResult } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { TextField } from '../registry/form';
import { fileToBase64, PageHeader, pick, useLang } from '../registry/shared';
import { EVIDENCE_TYPES, VerificationBadge } from './shared';

/**
 * Exceptional results held out of selection (FR-ASM-07): testers attach a photo or scan as evidence, and
 * the district (or above) verifies or rejects. The same list shows coaches where their results stand.
 */
export function VerificationPage() {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const verifier = can('results.verify') !== undefined;
  const q = useQuery({
    queryKey: ['assessment', 'held', verifier],
    queryFn: () => client.assessment.results.held(verifier),
  });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('assessment.verify.title')} intro={t('assessment.verify.intro')} />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('assessment.verify.empty')}</EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {q.data.map((r) => (
            <li key={r.id}>
              <HeldCard result={r} verifier={verifier} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HeldCard({ result: r, verifier }: { result: HeldResult; verifier: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const file = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: ['assessment'] });

  const attach = useMutation({
    mutationFn: async (f: File) =>
      client.assessment.results.attachEvidence(r.id, {
        fileName: f.name,
        mimeType: f.type as 'image/jpeg',
        dataBase64: await fileToBase64(f),
      }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('assessment.verify.attached') });
      await refresh();
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const decide = useMutation({
    mutationFn: (d: 'verified' | 'rejected') => client.assessment.results.verify(r.id, d, note.trim()),
    onSuccess: async (_x, d) => {
      toast({ tone: 'success', message: t(`assessment.verify.done.${d}`) });
      await refresh();
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const view = async () => {
    const bytes = await client.assessment.results.evidence(r.id);
    const url = URL.createObjectURL(new Blob([bytes]));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  return (
    <Card>
      <CardBody className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-semibold">
              <Link className="underline" to={`/athletes/${r.athleteId}`}>
                {pick(lang, r.nameEn, r.nameHi)}
              </Link>{' '}
              <span className="text-sm font-normal text-ink-muted tabular">{r.humanId}</span>
            </p>
            <p className="text-sm text-ink-muted">
              {r.institutionName}, {fmtDate(r.measuredOn)}
            </p>
          </div>
          <VerificationBadge state={r.verification} />
        </div>
        <p className="text-lg">
          {pick(lang, r.testName, r.testNameHi)}:{' '}
          <span className="font-semibold tabular">
            {r.value} {r.unit}
          </span>{' '}
          <span className="text-sm text-ink-muted">({t(`assessment.method.${r.method}`)})</span>
        </p>
        <div className="flex flex-wrap items-end gap-2">
          {r.hasEvidence && (
            <Button variant="secondary" onClick={() => void view()}>
              {t('assessment.verify.view')}
            </Button>
          )}
          {can('results.enter') !== undefined && (
            <>
              <Button variant="secondary" loading={attach.isPending} onClick={() => file.current?.click()}>
                {t('assessment.verify.attach')}
              </Button>
              <input
                ref={file}
                type="file"
                accept={EVIDENCE_TYPES}
                className="sr-only"
                tabIndex={-1}
                aria-label={t('assessment.verify.file')}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  if (f.size > EVIDENCE_MAX_BYTES)
                    toast({ tone: 'error', message: t('assessment.verify.tooLarge') });
                  else attach.mutate(f);
                }}
              />
            </>
          )}
        </div>
        {verifier && (
          <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
            <TextField
              className="min-w-60 flex-1"
              label={t('assessment.verify.note')}
              value={note}
              onChange={setNote}
            />
            <Button
              disabled={!r.hasEvidence}
              loading={decide.isPending && decide.variables === 'verified'}
              onClick={() => decide.mutate('verified')}
            >
              {t('assessment.verify.verify')}
            </Button>
            <Button
              variant="danger"
              loading={decide.isPending && decide.variables === 'rejected'}
              onClick={() => decide.mutate('rejected')}
            >
              {t('assessment.verify.reject')}
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
