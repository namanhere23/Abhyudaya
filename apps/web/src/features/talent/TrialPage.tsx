import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { CONSENT_METHODS, phoneSchema, type ConsentMethod } from '@khel/core';
import type { TrialDetail, TrialProspect } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Checkbox, Field, Input, Select } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';
import { fmt1 } from './shared';

/** A trial: prospects, their results and score, and the merit list once published. */
export function TrialPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { id = '' } = useParams();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const q = useQuery({ queryKey: ['trials', id], queryFn: () => client.trials.get(id) });
  const publish = useMutation({
    mutationFn: () => client.trials.publish(id),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('talent.trial.published') });
      await qc.invalidateQueries({ queryKey: ['trials'] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const tr = q.data;
  const editable = tr.status !== 'published';
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={pick(lang, tr.name, tr.nameHi)}
        intro={[fmtDate(tr.heldOn), tr.venue].filter(Boolean).join(' · ')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={editable ? 'action' : 'neutral'}>{t(`talent.trials.status.${tr.status}`)}</Badge>
            {editable && (
              <>
                <Button variant="secondary" onClick={() => setAdding(true)}>
                  {t('talent.trial.addProspect')}
                </Button>
                <Button
                  loading={publish.isPending}
                  disabled={!tr.prospects.some((p) => p.score !== null)}
                  onClick={() => publish.mutate()}
                >
                  {t('talent.trial.publish')}
                </Button>
              </>
            )}
          </div>
        }
      />
      {!tr.tests.length && <p className="text-sm text-ink-muted">{t('talent.trial.noBattery')}</p>}
      {!tr.prospects.length ? (
        <EmptyState>{t('talent.trial.empty')}</EmptyState>
      ) : (
        <div className="flex flex-col gap-3">
          {tr.prospects.map((p) => (
            <ProspectCard key={p.id} trial={tr} p={p} editable={editable} />
          ))}
        </div>
      )}
      {adding && <AddProspectDialog trialId={id} onClose={() => setAdding(false)} />}
    </div>
  );
}

function ProspectCard({ trial, p, editable }: { trial: TrialDetail; p: TrialProspect; editable: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(trial.tests.map((x) => [x.testCode, p.results[x.testCode]?.toString() ?? ''])),
  );
  const save = useMutation({
    mutationFn: () =>
      client.trials.recordResults(
        trial.id,
        p.id,
        Object.fromEntries(
          Object.entries(values)
            .filter(([, v]) => v.trim() !== '' && !Number.isNaN(Number(v)))
            .map(([k, v]) => [k, Number(v)]),
        ),
      ),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('talent.trial.resultsSaved') });
      await qc.invalidateQueries({ queryKey: ['trials', trial.id] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  return (
    <Card data-prospect={p.id}>
      <CardHeader
        title={
          <span>
            {p.meritRank !== null && <span className="me-2 tabular">{`#${p.meritRank}`}</span>}
            {pick(lang, p.name, p.nameHi)}
          </span>
        }
        description={[
          `${fmtDate(p.dateOfBirth)} · ${t(`sex.${p.sex}`, { defaultValue: p.sex })}`,
          t(`talent.consent.${p.consentMethod}`, { defaultValue: p.consentMethod }),
          p.talentPoolOptIn
            ? t('talent.trial.optIn')
            : t('talent.trial.purgeAfter', { date: fmtDate(p.purgeAfter) }),
        ].join(' · ')}
        actions={<span className="text-sm tabular">{`${t('talent.trial.score')} ${fmt1(p.score)}`}</span>}
      />
      {trial.tests.length > 0 && (
        <CardBody className="flex flex-wrap items-end gap-3">
          {trial.tests.map((x) => (
            <Field key={x.testCode} label={`${pick(lang, x.nameEn, x.nameHi)} (${x.unit})`} className="w-40">
              {({ id }) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  disabled={!editable}
                  value={values[x.testCode] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [x.testCode]: e.target.value }))}
                />
              )}
            </Field>
          ))}
          {editable && (
            <Button size="sm" variant="secondary" loading={save.isPending} onClick={() => save.mutate()}>
              {t('talent.trial.saveResults')}
            </Button>
          )}
        </CardBody>
      )}
    </Card>
  );
}

function AddProspectDialog({ trialId, onClose }: { trialId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [v, setV] = useState({ name: '', dateOfBirth: '', sex: '', guardianPhone: '' });
  const [consent, setConsent] = useState<ConsentMethod>('paper_guardian_otp');
  const [optIn, setOptIn] = useState(false);
  const [tried, setTried] = useState(false);
  const missing = {
    name: v.name.trim().length < 2,
    dateOfBirth: !v.dateOfBirth,
    sex: !v.sex,
    guardianPhone: v.guardianPhone !== '' && !phoneSchema.safeParse(v.guardianPhone).success,
  };
  const valid = !Object.values(missing).some(Boolean);
  const save = useMutation({
    mutationFn: () =>
      client.trials.addProspect(trialId, {
        name: v.name.trim(),
        dateOfBirth: v.dateOfBirth,
        sex: v.sex as 'F' | 'M' | 'X',
        guardianPhone: v.guardianPhone || undefined,
        consentMethod: consent,
        talentPoolOptIn: optIn,
      }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('talent.trial.prospectAdded') });
      await qc.invalidateQueries({ queryKey: ['trials'] });
      onClose();
    },
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((x) => ({ ...x, [k]: e.target.value }));
  const err = (bad: boolean) => (tried && bad ? t('common.required') : undefined);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('talent.trial.addProspect')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              setTried(true);
              if (valid) save.mutate();
            }}
          >
            {t('talent.trial.addProspect')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('talent.trial.name')} error={err(missing.name)} required className="sm:col-span-2">
          {({ id, invalid }) => (
            <Input id={id} aria-invalid={invalid} value={v.name} onChange={set('name')} />
          )}
        </Field>
        <Field label={t('talent.trial.dob')} error={err(missing.dateOfBirth)} required>
          {({ id, invalid }) => (
            <Input
              id={id}
              aria-invalid={invalid}
              type="date"
              value={v.dateOfBirth}
              onChange={set('dateOfBirth')}
            />
          )}
        </Field>
        <Field label={t('talent.trial.sex')} error={err(missing.sex)} required>
          {({ id, invalid }) => (
            <Select id={id} aria-invalid={invalid} value={v.sex} onChange={set('sex')}>
              <option value="" />
              {(['F', 'M', 'X'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`sex.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('talent.trial.guardianPhone')} error={err(missing.guardianPhone)}>
          {({ id, invalid }) => (
            <Input
              id={id}
              aria-invalid={invalid}
              inputMode="tel"
              value={v.guardianPhone}
              onChange={set('guardianPhone')}
            />
          )}
        </Field>
        <Field label={t('talent.trial.consent')} required>
          {({ id }) => (
            <Select id={id} value={consent} onChange={(e) => setConsent(e.target.value as ConsentMethod)}>
              {CONSENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(`talent.consent.${m}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="sm:col-span-2">
          <Checkbox label={t('talent.trial.optIn')} checked={optIn} onCheckedChange={setOptIn} />
          <p className="mt-1 text-xs text-ink-muted">{t('talent.trial.optInHint')}</p>
        </div>
        {save.isError && (
          <div className="sm:col-span-2">
            <ErrorState error={save.error} />
          </div>
        )}
      </div>
    </Dialog>
  );
}
