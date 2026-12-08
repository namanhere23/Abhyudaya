import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Field, Input, Select } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang, useLookups } from '../registry/shared';

/** Open trials for children outside the system (FR-ASM-09). */
export function TrialsPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ['trials'], queryFn: () => client.trials.list() });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('talent.trials.title')}
        intro={t('talent.trials.subtitle')}
        actions={<Button onClick={() => setCreating(true)}>{t('talent.trials.new')}</Button>}
      />
      <ResultBreakdown title={t('pageHighlights.byStage')} labels={q.data?.map((tr) => t(`talent.trials.status.${tr.status}`))} />
      {q.isPending ? (
        <Skeleton className="h-48" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('talent.trials.empty')}</EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {q.data.map((tr) => (
            <li key={tr.id}>
              <Card className="flex h-full flex-col gap-1 px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/talent/trials/${tr.id}`}
                    className="font-semibold text-action underline-offset-2 hover:underline"
                  >
                    {pick(lang, tr.name, tr.nameHi)}
                  </Link>
                  <Badge tone={tr.status === 'published' ? 'neutral' : 'action'}>
                    {t(`talent.trials.status.${tr.status}`)}
                  </Badge>
                </div>
                <p className="text-sm text-ink-muted">
                  {[tr.sportName, fmtDate(tr.heldOn), tr.venue, tr.districtName].filter(Boolean).join(' · ')}
                </p>
                <p className="text-sm text-ink tabular">
                  {t('talent.trials.prospects', { count: tr.prospects })}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {creating && <CreateTrialDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function CreateTrialDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, me } = useSession();
  const lookups = useLookups();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const batteries = useQuery({
    queryKey: ['assessment', 'batteries'],
    queryFn: () => client.assessment.batteries(),
  });
  const districtScoped = me?.position.scopeLevel === 'district';
  const [v, setV] = useState({
    name: '',
    sportId: '',
    heldOn: '',
    venue: '',
    batteryCode: '',
    districtId: '',
  });
  const [tried, setTried] = useState(false);
  const missing = { name: v.name.trim().length < 2, sportId: !v.sportId, heldOn: !v.heldOn };
  const valid = !Object.values(missing).some(Boolean);
  const save = useMutation({
    mutationFn: () =>
      client.trials.create({
        name: v.name.trim(),
        sportId: v.sportId,
        heldOn: v.heldOn,
        venue: v.venue.trim() || undefined,
        batteryCode: v.batteryCode || undefined,
        districtId: v.districtId || undefined,
      }),
    onSuccess: async (r) => {
      toast({ tone: 'success', message: t('talent.trials.created') });
      await qc.invalidateQueries({ queryKey: ['trials'] });
      onClose();
      void navigate(`/talent/trials/${r.id}`);
    },
  });
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) =>
    setV((x) => ({ ...x, [k]: e.target.value }));
  const err = (bad: boolean) => (tried && bad ? t('common.required') : undefined);
  const sportCode = lookups.data?.sports.find((s) => s.id === v.sportId)?.code;
  const options = (batteries.data ?? []).filter(
    (b) => !b.sportCode || !sportCode || b.sportCode === sportCode,
  );
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('talent.trials.new')}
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
            {t('talent.trials.create')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('talent.trials.name')} error={err(missing.name)} required className="sm:col-span-2">
          {({ id, invalid }) => (
            <Input id={id} aria-invalid={invalid} value={v.name} onChange={set('name')} />
          )}
        </Field>
        <Field label={t('talent.trials.sport')} error={err(missing.sportId)} required>
          {({ id, invalid }) => (
            <Select id={id} aria-invalid={invalid} value={v.sportId} onChange={set('sportId')}>
              <option value="" />
              {(lookups.data?.sports ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {pick(lang, s.name, s.nameHi)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('talent.trials.heldOn')} error={err(missing.heldOn)} required>
          {({ id, invalid }) => (
            <Input id={id} aria-invalid={invalid} type="date" value={v.heldOn} onChange={set('heldOn')} />
          )}
        </Field>
        <Field label={t('talent.trials.battery')}>
          {({ id }) => (
            <Select id={id} value={v.batteryCode} onChange={set('batteryCode')}>
              <option value="" />
              {options.map((b) => (
                <option key={b.code} value={b.code}>
                  {pick(lang, b.nameEn, b.nameHi)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('talent.trials.venue')}>
          {({ id }) => <Input id={id} value={v.venue} onChange={set('venue')} />}
        </Field>
        {!districtScoped && (
          <Field label={t('talent.filters.district')}>
            {({ id }) => (
              <Select id={id} value={v.districtId} onChange={set('districtId')}>
                <option value="" />
                {(lookups.data?.districts ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {pick(lang, d.name, d.nameHi)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {save.isError && (
          <div className="sm:col-span-2">
            <ErrorState error={save.error} />
          </div>
        )}
      </div>
    </Dialog>
  );
}
