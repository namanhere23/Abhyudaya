import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import type { SelectionInput } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Checkbox, Field, Input, Select } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang, useLookups } from '../registry/shared';

/** Selection events the user manages or reviews as a panel member (PRD §10.6 steps 3–5). */
export function SelectionsPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ['selections'], queryFn: () => client.selections.list() });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('talent.selections.title')}
        intro={t('talent.selections.subtitle')}
        actions={
          can('selection.manage') !== undefined && (
            <Button onClick={() => setCreating(true)}>{t('talent.selections.new')}</Button>
          )
        }
      />
      <ResultBreakdown title={t('pageHighlights.byStage')} labels={q.data?.map((s) => t(`talent.selections.status.${s.status}`))} />
      {q.isPending ? (
        <Skeleton className="h-48" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('talent.selections.empty')}</EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {q.data.map((s) => (
            <li key={s.id}>
              <Card className="flex h-full flex-col gap-1 px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/talent/selections/${s.id}`}
                    className="font-semibold text-action underline-offset-2 hover:underline"
                  >
                    {pick(lang, s.name, s.nameHi)}
                  </Link>
                  <Badge tone={s.status === 'decided' ? 'neutral' : 'action'}>
                    {t(`talent.selections.status.${s.status}`)}
                  </Badge>
                </div>
                <p className="text-sm text-ink-muted">
                  {[
                    pick(lang, s.sportName, s.sportNameHi),
                    `${s.ageMin}–${s.ageMax}`,
                    s.sex ? t(`sex.${s.sex}`) : t('talent.selections.anySex'),
                  ].join(' · ')}
                </p>
                <p className="text-sm text-ink tabular">
                  {t('talent.selections.counts', {
                    candidates: s.candidates,
                    decided: s.decided,
                    intake: s.intake,
                  })}
                </p>
                {s.panelExpiresAt && (
                  <p className="text-xs text-ink-muted">
                    {t('talent.selections.panelUntil', { date: fmtDate(s.panelExpiresAt) })}
                  </p>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
      {creating && <CreateSelectionDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateSelectionDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const lookups = useLookups();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [v, setV] = useState({
    name: '',
    nameHi: '',
    sportId: '',
    ageMin: '',
    ageMax: '',
    sex: '',
    intake: '',
    closesOn: '',
    minSignal: '',
  });
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [tried, setTried] = useState(false);
  const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
  const missing = {
    name: v.name.trim().length < 2,
    sportId: !v.sportId,
    ageMin: Number.isNaN(num(v.ageMin)),
    ageMax: Number.isNaN(num(v.ageMax)) || num(v.ageMax) < num(v.ageMin),
    intake: !Number.isInteger(num(v.intake)) || num(v.intake) < 1,
  };
  const valid = !Object.values(missing).some(Boolean);
  const save = useMutation({
    mutationFn: () => {
      const body: SelectionInput = {
        name: v.name.trim(),
        nameHi: v.nameHi.trim() || undefined,
        sportId: v.sportId,
        ageMin: num(v.ageMin),
        ageMax: num(v.ageMax),
        sex: (v.sex || null) as SelectionInput['sex'],
        intake: num(v.intake),
        closesOn: v.closesOn || undefined,
        criteria: {
          minSignal: v.minSignal ? Number(v.minSignal) : undefined,
          watchlistOnly: watchlistOnly || undefined,
        },
      };
      return client.selections.create(body);
    },
    onSuccess: async (r) => {
      toast({ tone: 'success', message: t('talent.selections.created') });
      await qc.invalidateQueries({ queryKey: ['selections'] });
      onClose();
      void navigate(`/talent/selections/${r.id}`);
    },
  });
  const err = (bad: boolean) => (tried && bad ? t('common.required') : undefined);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((x) => ({ ...x, [k]: e.target.value }));
  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => !o && onClose()}
      title={t('talent.selections.new')}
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
            {t('talent.selections.create')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('talent.selections.name')} error={err(missing.name)} required>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={v.name}
              onChange={set('name')}
            />
          )}
        </Field>
        <Field label={t('talent.selections.nameHi')}>
          {({ id }) => <Input id={id} lang="hi" value={v.nameHi} onChange={set('nameHi')} />}
        </Field>
        <Field label={t('talent.selections.sport')} error={err(missing.sportId)} required>
          {({ id, describedBy, invalid }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={v.sportId}
              onChange={set('sportId')}
            >
              <option value="" />
              {(lookups.data?.sports ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {pick(lang, s.name, s.nameHi)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('talent.selections.sex')}>
          {({ id }) => (
            <Select id={id} value={v.sex} onChange={set('sex')}>
              <option value="">{t('talent.selections.anySex')}</option>
              {(['F', 'M', 'X'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`sex.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('talent.selections.ageMin')} error={err(missing.ageMin)} required>
          {({ id, invalid }) => (
            <Input
              id={id}
              aria-invalid={invalid}
              inputMode="decimal"
              value={v.ageMin}
              onChange={set('ageMin')}
            />
          )}
        </Field>
        <Field label={t('talent.selections.ageMax')} error={err(missing.ageMax)} required>
          {({ id, invalid }) => (
            <Input
              id={id}
              aria-invalid={invalid}
              inputMode="decimal"
              value={v.ageMax}
              onChange={set('ageMax')}
            />
          )}
        </Field>
        <Field label={t('talent.selections.intake')} error={err(missing.intake)} required>
          {({ id, invalid }) => (
            <Input
              id={id}
              aria-invalid={invalid}
              inputMode="numeric"
              value={v.intake}
              onChange={set('intake')}
            />
          )}
        </Field>
        <Field label={t('talent.selections.closesOn')}>
          {({ id }) => <Input id={id} type="date" value={v.closesOn} onChange={set('closesOn')} />}
        </Field>
        <Field label={t('talent.selections.minSignal')}>
          {({ id }) => <Input id={id} inputMode="numeric" value={v.minSignal} onChange={set('minSignal')} />}
        </Field>
        <div className="self-end pb-2">
          <Checkbox
            label={t('talent.selections.watchlistOnly')}
            checked={watchlistOnly}
            onCheckedChange={setWatchlistOnly}
          />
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
