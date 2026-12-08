import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import type { DuplicateCandidate } from '@khel/api-client';
import { Button, IconButton } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Checkbox, Switch } from '../../components/ui/fields';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../lib/session';
import { queueOwner } from '../../lib/offline-queue';
import { useDraftRecovery } from '../../lib/draft-recovery';
import { registrationDraft, isRegistrationDraft } from '../../lib/draft-policies';
import { DraftNotice, UnsavedChangesGuard } from '../../components/recovery/DraftRecovery';
import { TextField, SelectField } from './form';
import { PageHeader, pick, problemFields, ruleCode, todayIso, useLang, useLookups } from './shared';
import {
  consentPhones,
  emptyDraft,
  STEPS,
  toInput,
  validateStep,
  type AthleteDraft,
  type Step,
  type StepErrors,
} from './wizard';

/** Athlete registration wizard (FR-REG-01…03, FR-REG-08): person → placement → guardians → consent. */
export function RegisterAthletePage() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const { client, can, me } = useSession();
  const lookups = useLookups();
  const [draft, setDraft] = useState<AthleteDraft>(emptyDraft);
  const [step, setStep] = useState<Step>('person');
  const [errors, setErrors] = useState<StepErrors>({});
  const [candidates, setCandidates] = useState<DuplicateCandidate[]>([]);
  const recovery = useDraftRecovery({
    owner: me ? queueOwner(me) : '',
    entity: 'registration:new',
    value: draft,
    initial: emptyDraft(),
    serialize: registrationDraft,
    validate: isRegistrationDraft,
  });
  const today = todayIso();
  const set = (patch: Partial<AthleteDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const err = (field: string) => (errors[field] ? t(`registry.errors.${errors[field]}`) : undefined);

  const squads = useQuery({ queryKey: ['registry', 'squads'], queryFn: () => client.registry.squads.list() });
  const canPickInstitution = can('institutions.view') !== undefined;
  const institutions = useQuery({
    queryKey: ['registry', 'institutions', 'all'],
    queryFn: () => client.registry.institutions.list({ limit: 200 }),
    enabled: canPickInstitution,
  });

  const placement = useMemo(() => {
    const sq = squads.data?.find((s) => s.id === draft.squadId);
    return sq
      ? { institutionId: sq.institutionId, sportId: sq.sportId, squadId: sq.id }
      : { institutionId: draft.institutionId, sportId: draft.sportId, squadId: null };
  }, [squads.data, draft.squadId, draft.institutionId, draft.sportId]);

  const index = STEPS.indexOf(step);
  const go = async (to: Step) => {
    if (STEPS.indexOf(to) > index) {
      const e = validateStep(step, draft, today);
      setErrors(e);
      if (Object.keys(e).length) return;
      // Duplicates are checked as soon as name, birth date and place are known (FR-REG-03).
      if (step === 'placement') {
        const res = await client.registry.athletes
          .duplicates({
            nameEn: draft.nameEn,
            nameHi: draft.nameHi || null,
            dateOfBirth: draft.dateOfBirth,
            sex: draft.sex as 'F',
            institutionId: placement.institutionId,
            phone: draft.phone || null,
          })
          .catch(() => ({ candidates: [] }));
        setCandidates(res.candidates);
      }
    }
    setErrors({});
    setStep(to);
  };

  const sendCode = useMutation({
    mutationFn: (phone: string) => client.registry.athletes.sendConsentOtp(phone, draft.nameEn, lang),
    onSuccess: (r) => {
      set({ otpId: r.otpId, otpCode: r.demoCode ?? '' });
      toast({ message: t('registry.consent.codeSent'), tone: 'success' });
    },
  });

  const submit = useMutation({
    mutationFn: () =>
      client.registry.athletes.create(
        toInput(draft, placement, lookups.data?.consentNotice?.version ?? null),
      ),
    onSuccess: async (r) => {
      recovery.clear();
      await qc.invalidateQueries({ queryKey: ['registry', 'athletes'] });
      toast({ message: t('registry.athletes.registered', { id: r.humanId }), tone: 'success' });
      navigate(`/athletes/${r.id}`);
    },
    onError: async (e) => {
      if (ruleCode(e) === 'possible_duplicate') {
        const res = await client.registry.athletes.duplicates({
          nameEn: draft.nameEn,
          dateOfBirth: draft.dateOfBirth,
          sex: draft.sex as 'F',
          institutionId: placement.institutionId,
        });
        setCandidates(res.candidates);
      }
      setErrors(Object.fromEntries(Object.keys(problemFields(e)).map((k) => [k, 'server'])));
    },
  });

  const onSubmit = () => {
    const e = validateStep('consent', draft, today);
    if (candidates.length && !draft.overrideReason) e.overrideReason = 'overrideReason';
    setErrors(e);
    if (!Object.keys(e).length) submit.mutate();
  };

  const sexOptions = (['F', 'M', 'X'] as const).map((s) => ({ value: s, label: t(`sex.${s}`) }));
  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-5"
      onChangeCapture={recovery.changed}
      onClickCapture={recovery.changed}
    >
      <UnsavedChangesGuard dirty={recovery.dirty} shouldBlock={recovery.shouldBlock} />
      <DraftNotice
        kind="registration"
        pending={!!recovery.pending}
        saved={recovery.saved}
        onDiscard={recovery.discard}
        onRestore={() => {
          if (squads.isPending || lookups.isPending || (canPickInstitution && institutions.isPending)) {
            toast({ message: t('common.loading') });
            return;
          }
          const restored = recovery.restore();
          if (restored) {
            const squadValid = !restored.squadId || squads.data?.some((s) => s.id === restored.squadId);
            const institutionValid =
              !restored.institutionId ||
              institutions.data?.items.some((i) => i.id === restored.institutionId);
            const sportValid =
              !restored.sportId || lookups.data?.sports.some((s) => s.id === restored.sportId);
            if (!squadValid || !institutionValid || !sportValid) {
              toast({ tone: 'error', message: t('webRecovery.placementChanged') });
              recovery.discard();
              return;
            }
            setDraft({ ...draft, ...restored });
            setStep('person');
          }
        }}
      />
      <PageHeader title={t('registry.athletes.register')} intro={t('registry.wizard.intro')} />
      <ol className="flex flex-wrap gap-x-5 gap-y-2" aria-label={t('registry.wizard.steps')}>
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={s === step ? 'step' : undefined}
            className={`border-b-2 pb-1.5 text-sm ${s === step ? 'border-action font-semibold text-ink' : i < index ? 'border-line-strong text-ink' : 'border-transparent text-ink-muted'}`}
          >
            {i + 1}. {t(`registry.wizard.${s}`)}
          </li>
        ))}
      </ol>

      {candidates.length > 0 && (
        <Card role="alert" className="border-warning">
          <CardHeader title={t('registry.duplicates.title')} description={t('registry.duplicates.intro')} />
          <CardBody className="flex flex-col gap-3">
            <ul className="flex flex-col gap-2">
              {candidates.map((c) => (
                <li
                  key={c.athleteId}
                  className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2 text-sm"
                >
                  <span>
                    {c.inScope ? (
                      <Link className="font-medium underline" to={`/athletes/${c.athleteId}`}>
                        {pick(lang, c.nameEn, c.nameHi)}
                      </Link>
                    ) : (
                      <span className="font-medium">{pick(lang, c.nameEn, c.nameHi)}</span>
                    )}{' '}
                    <span className="tabular text-ink-muted">{c.humanId}</span> · {c.birthYear} ·{' '}
                    {c.institutionName ?? c.districtName ?? ''}
                  </span>
                  <span className="text-ink-muted">
                    {c.reasons
                      .map((r) => t(`registry.duplicates.reason.${r}`, { defaultValue: r }))
                      .join(', ')}
                  </span>
                </li>
              ))}
            </ul>
            <SelectField
              label={t('registry.duplicates.overrideReason')}
              value={draft.overrideReason}
              onChange={(v) => set({ overrideReason: v })}
              placeholder={t('registry.duplicates.chooseReason')}
              options={(lookups.data?.reasonCodes.duplicate_override ?? []).map((r) => ({
                value: r.code,
                label: pick(lang, r.labelEn, r.labelHi),
              }))}
              error={err('overrideReason')}
            />
            <TextField
              label={t('registry.duplicates.note')}
              value={draft.overrideNote}
              onChange={(v) => set({ overrideNote: v })}
            />
          </CardBody>
        </Card>
      )}

      <Card>
        <CardBody className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {step === 'person' && (
            <>
              <TextField
                label={t('registry.fields.nameEn')}
                value={draft.nameEn}
                onChange={(v) => set({ nameEn: v })}
                error={err('nameEn')}
                required
                autoComplete="off"
              />
              <TextField
                label={t('registry.fields.nameHi')}
                value={draft.nameHi}
                onChange={(v) => set({ nameHi: v })}
                lang="hi"
              />
              <TextField
                label={t('registry.fields.dateOfBirth')}
                type="date"
                value={draft.dateOfBirth}
                onChange={(v) => set({ dateOfBirth: v })}
                error={err('dateOfBirth')}
                required
              />
              <SelectField
                label={t('registry.fields.sex')}
                value={draft.sex}
                onChange={(v) => set({ sex: v as AthleteDraft['sex'] })}
                options={sexOptions}
                placeholder=""
                error={err('sex')}
                required
              />
              <TextField
                label={t('registry.fields.phone')}
                type="tel"
                inputMode="tel"
                value={draft.phone}
                onChange={(v) => set({ phone: v })}
                error={err('phone')}
                hint={t('registry.wizard.phoneHint')}
              />
              <TextField
                label={t('registry.fields.email')}
                type="email"
                value={draft.email}
                onChange={(v) => set({ email: v })}
                error={err('email')}
              />
            </>
          )}
          {step === 'placement' && (
            <>
              <SelectField
                className="sm:col-span-2"
                label={t('registry.fields.squad')}
                value={draft.squadId}
                onChange={(v) => set({ squadId: v })}
                placeholder={canPickInstitution ? t('registry.wizard.noSquadYet') : ''}
                options={(squads.data ?? []).map((s) => ({
                  value: s.id,
                  label: `${s.name} — ${s.institutionName} (${pick(lang, s.sportName, s.sportNameHi)})`,
                }))}
                error={err('squadId')}
                required={!canPickInstitution}
              />
              {!draft.squadId && canPickInstitution && (
                <>
                  <SelectField
                    label={t('registry.fields.institution')}
                    value={draft.institutionId}
                    onChange={(v) => set({ institutionId: v })}
                    placeholder=""
                    options={(institutions.data?.items ?? []).map((i) => ({
                      value: i.id,
                      label: pick(lang, i.name, i.nameHi),
                    }))}
                  />
                  <SelectField
                    label={t('registry.fields.sport')}
                    value={draft.sportId}
                    onChange={(v) => set({ sportId: v })}
                    placeholder=""
                    options={(lookups.data?.sports ?? []).map((s) => ({
                      value: s.id,
                      label: pick(lang, s.name, s.nameHi),
                    }))}
                  />
                </>
              )}
              <TextField
                label={t('registry.fields.enrolledOn')}
                type="date"
                value={draft.enrolledOn}
                onChange={(v) => set({ enrolledOn: v })}
                error={err('enrolledOn')}
                hint={t('registry.wizard.enrolledHint')}
              />
              <div className="self-end pb-2">
                <Switch
                  checked={draft.residential}
                  onCheckedChange={(v) => set({ residential: v })}
                  label={t('registry.fields.residential')}
                />
              </div>
            </>
          )}
          {step === 'guardians' && (
            <div className="flex flex-col gap-4 sm:col-span-2">
              <p className="text-sm text-ink-muted">{t('registry.wizard.guardiansIntro')}</p>
              {draft.guardians.map((g, i) => {
                const upd = (patch: Partial<typeof g>) =>
                  set({ guardians: draft.guardians.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                return (
                  <fieldset
                    key={i}
                    className="grid min-w-0 gap-3 rounded-[var(--radius-card)] border border-line p-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_10rem_10rem_auto]"
                  >
                    <legend className="px-1 text-sm font-medium">
                      {t('registry.guardians.nth', { n: i + 1 })}
                    </legend>
                    <TextField
                      label={t('registry.fields.name')}
                      value={g.name}
                      onChange={(v) => upd({ name: v })}
                      error={err(`guardians.${i}.name`)}
                    />
                    <TextField
                      label={t('registry.fields.relationship')}
                      value={g.relationship}
                      onChange={(v) => upd({ relationship: v })}
                      error={err(`guardians.${i}.relationship`)}
                    />
                    <TextField
                      label={t('registry.fields.phone')}
                      type="tel"
                      inputMode="tel"
                      value={g.phone}
                      onChange={(v) => upd({ phone: v })}
                      error={err(`guardians.${i}.phone`)}
                    />
                    {draft.guardians.length > 1 && (
                      <IconButton
                        className="self-end"
                        label={t('common.delete')}
                        onClick={() => set({ guardians: draft.guardians.filter((_, j) => j !== i) })}
                      >
                        <Trash2 aria-hidden className="size-4" />
                      </IconButton>
                    )}
                  </fieldset>
                );
              })}
              <Button
                variant="ghost"
                size="sm"
                className="self-start"
                icon={<Plus aria-hidden className="size-4" />}
                onClick={() =>
                  set({
                    guardians: [
                      ...draft.guardians,
                      { name: '', relationship: '', phone: '', isPrimary: false },
                    ],
                  })
                }
              >
                {t('registry.guardians.add')}
              </Button>
            </div>
          )}
          {step === 'consent' && (
            <div className="flex flex-col gap-4 sm:col-span-2">
              <Switch
                checked={draft.consentNow}
                onCheckedChange={(v) => set({ consentNow: v })}
                label={t('registry.consent.recordNow')}
              />
              {!draft.consentNow && (
                <p className="text-sm text-ink-muted">{t('registry.consent.laterHint')}</p>
              )}
              {draft.consentNow && lookups.data?.consentNotice && (
                <>
                  <details className="rounded-[var(--radius-card)] border border-line p-3 text-sm">
                    <summary className="cursor-pointer font-medium">
                      {pick(lang, lookups.data.consentNotice.titleEn, lookups.data.consentNotice.titleHi)}
                    </summary>
                    <p className="mt-2 whitespace-pre-line text-ink-muted">
                      {pick(lang, lookups.data.consentNotice.bodyEn, lookups.data.consentNotice.bodyHi)}
                    </p>
                  </details>
                  <fieldset className="flex flex-col gap-2">
                    <legend className="mb-1 text-sm font-medium">{t('registry.consent.purposes')}</legend>
                    {lookups.data.consentPurposes.map((p) => (
                      <Checkbox
                        key={p}
                        checked={draft.purposes.includes(p)}
                        onCheckedChange={(on) =>
                          set({
                            purposes: on ? [...draft.purposes, p] : draft.purposes.filter((x) => x !== p),
                          })
                        }
                        label={t(`registry.consent.purpose.${p}`)}
                      />
                    ))}
                    {errors.purposes && <p className="text-sm text-danger">{err('purposes')}</p>}
                  </fieldset>
                  <div className="flex flex-wrap items-end gap-2">
                    {consentPhones(draft).map((phone) => (
                      <Button
                        key={phone}
                        variant="secondary"
                        size="sm"
                        loading={sendCode.isPending && sendCode.variables === phone}
                        onClick={() => sendCode.mutate(phone)}
                      >
                        {t('registry.consent.sendCodeTo', { phone: `••••••${phone.slice(-4)}` })}
                      </Button>
                    ))}
                  </div>
                  <TextField
                    label={t('registry.consent.code')}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={draft.otpCode}
                    onChange={(v) => set({ otpCode: v })}
                    error={err('otpCode')}
                    className="max-w-48"
                  />
                </>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      {submit.isError && ruleCode(submit.error) !== 'possible_duplicate' && (
        <p role="alert" className="text-sm text-danger">
          {submit.error.message}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" disabled={index === 0} onClick={() => void go(STEPS[index - 1]!)}>
          {t('common.back')}
        </Button>
        {step === 'consent' ? (
          <Button loading={submit.isPending} onClick={onSubmit}>
            {t('registry.athletes.registerSubmit')}
          </Button>
        ) : (
          <Button onClick={() => void go(STEPS[index + 1]!)}>{t('common.next')}</Button>
        )}
      </div>
    </div>
  );
}
