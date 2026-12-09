import { Link } from 'react-router';
import { journeyPath } from '@khel/core';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Printer, Plus, Trash2 } from 'lucide-react';
import type { AthleteDetail, EnrolmentRow } from '@khel/api-client';
import type { ConsentPurpose, EnrolmentStatus } from '@khel/core';
import { Button, IconButton } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Checkbox } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextField } from './form';
import { pick, problemFields, todayIso, useLang, useLookups } from './shared';

function useRefresh(id: string) {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['registry', 'athlete', id] }),
      qc.invalidateQueries({ queryKey: ['registry', 'athletes'] }),
    ]);
}

/* -------------------------------- guardians -------------------------------- */

export function GuardiansSection({ athlete, canManage }: { athlete: AthleteDetail; canManage: boolean }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const refresh = useRefresh(athlete.id);
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const remove = useMutation({
    mutationFn: (guardianId: string) => client.registry.athletes.removeGuardian(athlete.id, guardianId),
    onSuccess: refresh,
    onError: (e) => toast({ message: e.message, tone: 'error' }),
  });
  return (
    <Card>
      <CardHeader
        title={t('registry.tabs.guardians')}
        actions={
          canManage && (
            <Button
              size="sm"
              variant="secondary"
              icon={<Plus aria-hidden className="size-4" />}
              onClick={() => setAdding(true)}
            >
              {t('registry.guardians.add')}
            </Button>
          )
        }
      />
      <CardBody>
        {athlete.guardians.length === 0 ? (
          <EmptyState title={t('registry.guardians.none')} />
        ) : (
          <ul className="divide-y divide-line">
            {athlete.guardians.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-2">
                <div>
                  <p className="font-medium">
                    {g.name} {g.isPrimary && <Badge tone="action">{t('registry.guardians.primary')}</Badge>}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {g.relationship} · <span className="tabular">{g.phone ?? t('registry.masked')}</span>
                  </p>
                </div>
                {canManage && (
                  <IconButton label={t('common.delete')} onClick={() => remove.mutate(g.id)}>
                    <Trash2 aria-hidden className="size-4" />
                  </IconButton>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
      {adding && <AddGuardianDialog athleteId={athlete.id} onClose={() => setAdding(false)} />}
    </Card>
  );
}

function AddGuardianDialog({ athleteId, onClose }: { athleteId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const refresh = useRefresh(athleteId);
  const [g, setG] = useState({ name: '', relationship: '', phone: '', isPrimary: false });
  const save = useMutation({
    mutationFn: () => client.registry.athletes.addGuardian(athleteId, g),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  const errs = problemFields(save.error);
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('registry.guardians.add')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <TextField
          label={t('registry.fields.name')}
          value={g.name}
          onChange={(v) => setG({ ...g, name: v })}
          error={errs.name}
          required
        />
        <TextField
          label={t('registry.fields.relationship')}
          value={g.relationship}
          onChange={(v) => setG({ ...g, relationship: v })}
          error={errs.relationship}
          required
        />
        <TextField
          label={t('registry.fields.phone')}
          type="tel"
          value={g.phone}
          onChange={(v) => setG({ ...g, phone: v })}
          error={errs.phone}
          required
        />
        <Checkbox
          checked={g.isPrimary}
          onCheckedChange={(v) => setG({ ...g, isPrimary: v })}
          label={t('registry.guardians.makePrimary')}
        />
      </div>
    </Dialog>
  );
}

/* -------------------------------- enrolments -------------------------------- */

export function EnrolmentsSection({ athlete, canManage }: { athlete: AthleteDetail; canManage: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const lookups = useLookups();
  const [changing, setChanging] = useState<EnrolmentRow | null>(null);
  const reason = (code: string | null) => {
    const r = lookups.data?.reasonCodes.exit_reason?.find((x) => x.code === code);
    return r ? pick(lang, r.labelEn, r.labelHi) : code;
  };
  return (
    <Card>
      <CardHeader title={t('registry.tabs.enrolments')} description={t('registry.enrolment.historyIntro')} />
      <CardBody>
        <ol className="flex flex-col gap-3">
          {athlete.enrolments.map((e) => {
            const open = e.status === 'active' || e.status === 'on_leave';
            return (
              <li
                key={e.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-card)] border border-line p-3"
              >
                <div>
                  <p className="font-medium">
                    {pick(lang, e.sportName, e.sportNameHi)} ·{' '}
                    {pick(lang, e.institutionName, e.institutionNameHi)}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {e.squadName ?? t('registry.enrolment.noSquad')} · {fmtDate(e.startOn)} –{' '}
                    {e.endOn ? fmtDate(e.endOn) : t('registry.enrolment.present')}
                    {e.exitReasonCode && ` · ${reason(e.exitReasonCode)}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {e.isPrimary && <Badge>{t('registry.enrolment.primary')}</Badge>}
                  <Badge tone={open ? 'action' : 'neutral'}>
                    {t(`registry.enrolment.status.${e.status}`)}
                  </Badge>
                  {canManage && open && (
                    <Button size="sm" variant="secondary" onClick={() => setChanging(e)}>
                      {t('registry.enrolment.change')}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </CardBody>
      {changing && (
        <ChangeEnrolmentDialog
          athleteId={athlete.id}
          enrolment={changing}
          onClose={() => setChanging(null)}
        />
      )}
    </Card>
  );
}

function ChangeEnrolmentDialog({
  athleteId,
  enrolment,
  onClose,
}: {
  athleteId: string;
  enrolment: EnrolmentRow;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const lookups = useLookups();
  const refresh = useRefresh(athleteId);
  const options: EnrolmentStatus[] =
    enrolment.status === 'on_leave'
      ? ['active', 'exited', 'transferred']
      : ['on_leave', 'exited', 'transferred'];
  const [status, setStatus] = useState<EnrolmentStatus>(options[0]!);
  const [reasonCode, setReason] = useState('');
  const [effectiveOn, setOn] = useState(todayIso());
  const [toInstitutionId, setTo] = useState('');
  const institutions = useQuery({
    queryKey: ['registry', 'institutions', 'sport', enrolment.sportId],
    queryFn: () => client.registry.institutions.list({ sportId: enrolment.sportId, limit: 200 }),
    enabled: status === 'transferred' && can('institutions.view') !== undefined,
  });
  const save = useMutation({
    mutationFn: () =>
      client.registry.athletes.changeEnrolment(enrolment.id, {
        status,
        effectiveOn,
        reasonCode: reasonCode || null,
        toInstitutionId: status === 'transferred' ? toInstitutionId || null : null,
      }),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  const errs = problemFields(save.error);
  const needsReason = status === 'exited' || status === 'transferred';
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('registry.enrolment.change')}
      description={`${pick(lang, enrolment.sportName, enrolment.sportNameHi)} · ${enrolment.institutionName}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <SelectField
          label={t('registry.fields.status')}
          value={status}
          onChange={(v) => setStatus(v as EnrolmentStatus)}
          options={options.map((o) => ({ value: o, label: t(`registry.enrolment.action.${o}`) }))}
        />
        {needsReason && (
          <SelectField
            label={t('registry.enrolment.reason')}
            value={reasonCode}
            onChange={setReason}
            placeholder=""
            required
            error={errs.reasonCode}
            options={(lookups.data?.reasonCodes.exit_reason ?? []).map((r) => ({
              value: r.code,
              label: pick(lang, r.labelEn, r.labelHi),
            }))}
          />
        )}
        {status === 'transferred' && (
          <SelectField
            label={t('registry.enrolment.toInstitution')}
            value={toInstitutionId}
            onChange={setTo}
            placeholder=""
            required
            error={errs.toInstitutionId}
            options={(institutions.data?.items ?? [])
              .filter((i) => i.id !== enrolment.institutionId)
              .map((i) => ({ value: i.id, label: pick(lang, i.name, i.nameHi) }))}
          />
        )}
        <TextField
          label={t('registry.enrolment.effectiveOn')}
          type="date"
          value={effectiveOn}
          onChange={setOn}
          error={errs.effectiveOn}
          required
        />
        {save.isError && !Object.keys(errs).length && (
          <p role="alert" className="text-sm text-danger">
            {save.error.message}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/* --------------------------------- consent --------------------------------- */

export function ConsentSection({ athlete, canManage }: { athlete: AthleteDetail; canManage: boolean }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const refresh = useRefresh(athlete.id);
  const [recording, setRecording] = useState(false);
  const withdraw = useMutation({
    mutationFn: (p: ConsentPurpose) => client.registry.athletes.withdrawConsent(athlete.id, [p]),
    onSuccess: refresh,
  });
  return (
    <Card>
      <CardHeader
        title={t('registry.consent.title')}
        description={t('registry.consent.intro')}
        actions={
          canManage && (
            <Button size="sm" onClick={() => setRecording(true)}>
              {t('registry.consent.record')}
            </Button>
          )
        }
      />
      <CardBody className="flex flex-col gap-4">
        <div>
          <h3 className="text-sm font-medium">{t('registry.consent.inForce')}</h3>
          {athlete.consentPurposes.length === 0 ? (
            <p className="mt-1 text-sm text-ink-muted">{t('registry.consent.noneInForce')}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {athlete.consentPurposes.map((p) => (
                <li key={p} className="flex items-center justify-between gap-2">
                  <span>{t(`registry.consent.purpose.${p}`)}</span>
                  {canManage && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={withdraw.isPending && withdraw.variables === p}
                      onClick={() => withdraw.mutate(p)}
                    >
                      {t('registry.consent.withdraw')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h3 className="text-sm font-medium">{t('registry.consent.history')}</h3>
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {athlete.consents.map((c) => (
              <li key={c.id} className="rounded-[var(--radius-card)] border border-line p-2">
                <p>
                  {fmtDateTime(c.givenAt)} · {t(`registry.consent.method.${c.method}`)} ·{' '}
                  {t('registry.consent.notice', { version: c.noticeVersion })}
                </p>
                <p className="text-ink-muted">
                  {c.purposes.map((p) => t(`registry.consent.purpose.${p}`)).join(', ')}
                  {c.guardianName && ` · ${c.guardianName}`}
                  {c.withdrawnPurposes.length > 0 &&
                    ` · ${t('registry.consent.withdrawnList', { list: c.withdrawnPurposes.map((p) => t(`registry.consent.purpose.${p}`)).join(', ') })}`}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </CardBody>
      {recording && <RecordConsentDialog athlete={athlete} onClose={() => setRecording(false)} />}
    </Card>
  );
}

function RecordConsentDialog({ athlete, onClose }: { athlete: AthleteDetail; onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const lookups = useLookups();
  const refresh = useRefresh(athlete.id);
  const toast = useToast();
  const [purposes, setPurposes] = useState<ConsentPurpose[]>(['development_monitoring']);
  const [otp, setOtp] = useState({ id: '', code: '' });
  const phones = [...athlete.guardians.map((g) => g.phone), athlete.phone].filter((p): p is string => !!p);
  const send = useMutation({
    mutationFn: (phone: string) => client.registry.athletes.sendConsentOtp(phone, athlete.nameEn, lang),
    onSuccess: (r) => {
      setOtp({ id: r.otpId, code: r.demoCode ?? '' });
      toast({ message: t('registry.consent.codeSent'), tone: 'success' });
    },
  });
  const save = useMutation({
    mutationFn: () =>
      client.registry.athletes.recordConsent(athlete.id, {
        noticeVersion: lookups.data!.consentNotice!.version,
        purposes,
        method: 'paper_guardian_otp',
        otpId: otp.id,
        otpCode: otp.code,
      }),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => !o && onClose()}
      title={t('registry.consent.record')}
      description={
        lookups.data?.consentNotice
          ? pick(lang, lookups.data.consentNotice.titleEn, lookups.data.consentNotice.titleHi)
          : undefined
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={save.isPending}
            disabled={!otp.id || !/^\d{6}$/.test(otp.code) || !purposes.length}
            onClick={() => save.mutate()}
          >
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {lookups.data?.consentNotice && (
          <p className="max-h-40 overflow-y-auto text-sm whitespace-pre-line text-ink-muted">
            {pick(lang, lookups.data.consentNotice.bodyEn, lookups.data.consentNotice.bodyHi)}
          </p>
        )}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t('registry.consent.purposes')}</legend>
          {(lookups.data?.consentPurposes ?? []).map((p) => (
            <Checkbox
              key={p}
              checked={purposes.includes(p)}
              onCheckedChange={(on) => setPurposes(on ? [...purposes, p] : purposes.filter((x) => x !== p))}
              label={t(`registry.consent.purpose.${p}`)}
            />
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          {phones.map((p) => (
            <Button
              key={p}
              size="sm"
              variant="secondary"
              loading={send.isPending && send.variables === p}
              onClick={() => send.mutate(p)}
            >
              {t('registry.consent.sendCodeTo', { phone: `••••••${p.slice(-4)}` })}
            </Button>
          ))}
        </div>
        <TextField
          label={t('registry.consent.code')}
          inputMode="numeric"
          autoComplete="one-time-code"
          value={otp.code}
          onChange={(v) => setOtp({ ...otp, code: v })}
          className="max-w-48"
        />
        {save.isError && (
          <p role="alert" className="text-sm text-danger">
            {save.error.message}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/* --------------------------------- ID card --------------------------------- */

/** The bilingual ID card with its signed QR, ready to print (FR-REG-02). */
export function IdCardSection({
  kind,
  id,
  humanId,
  payload,
}: {
  payload: string;
  kind: 'athlete' | 'coach';
  id: string;
  humanId: string;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const svg = useQuery({
    queryKey: ['registry', 'card', kind, id],
    queryFn: () =>
      kind === 'athlete' ? client.registry.athletes.cardSvg(id) : client.registry.coaches.cardSvg(id),
  });
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!svg.data) return;
    const u = URL.createObjectURL(new Blob([svg.data], { type: 'image/svg+xml' }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [svg.data]);

  const print = () => {
    const w = window.open('', '_blank', 'noopener=no');
    if (!w || !svg.data) return;
    w.document.title = humanId;
    w.document.body.style.margin = '0';
    // The card is drawn at ID-1 size (85.6 × 54 mm).
    w.document.body.innerHTML = svg.data.replace('<svg', '<svg style="width:85.6mm;height:54mm"');
    w.focus();
    w.print();
  };

  if (svg.isPending) return <Skeleton className="aspect-[1.586] max-w-md" />;
  if (svg.isError) return <ErrorState error={svg.error} onRetry={() => void svg.refetch()} />;
  return (
    <Card>
      <CardHeader
        title={t('registry.tabs.card')}
        description={t('registry.card.intro')}
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon={<Printer aria-hidden className="size-4" />}
            onClick={print}
          >
            {t('common.print')}
          </Button>
        }
      />
      <CardBody>
        <Link className="mb-3 inline-block font-medium underline" to={journeyPath(payload)}>
          {t('journey.open')}
        </Link>
        {url && (
          <img
            src={url}
            alt={t('registry.card.alt', { id: humanId })}
            className="w-full max-w-md rounded-[12px] border border-line"
          />
        )}
      </CardBody>
    </Card>
  );
}
