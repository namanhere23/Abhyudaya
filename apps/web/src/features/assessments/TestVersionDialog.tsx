import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { PlausibilityBand, TestDefinition } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextAreaField, TextField } from '../registry/form';
import { pick, problemFields, useLang } from '../registry/shared';

type BandDraft = { sex: string; ageMin: string; ageMax: string; min: string; max: string };
const toDraft = (b: PlausibilityBand): BandDraft => ({
  sex: b.sex?.join(',') ?? '',
  ageMin: String(b.ageMin),
  ageMax: String(b.ageMax),
  min: String(b.min),
  max: String(b.max),
});
const fromDraft = (b: BandDraft): PlausibilityBand => ({
  ...(b.sex ? { sex: b.sex.split(',') as ('F' | 'M' | 'X')[] } : {}),
  ageMin: Number(b.ageMin),
  ageMax: Number(b.ageMax),
  min: Number(b.min),
  max: Number(b.max),
});
const num = (v: string) => v.replace(/[^\d.]/g, '');

/** One test: its protocol and version history; editors save a change as the next version, with a reason. */
export function TestVersionDialog({
  code,
  editor,
  onClose,
}: {
  code: string;
  editor: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['assessment', 'test', code],
    queryFn: () => client.assessment.tests.get(code),
  });
  const [editing, setEditing] = useState(false);
  const cur = q.data?.current;
  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => !o && onClose()}
      title={cur ? pick(lang, cur.nameEn, cur.nameHi) : code}
      description={cur ? t('assessment.library.version', { n: cur.version }) : undefined}
    >
      {q.isPending ? (
        <Skeleton className="h-48" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : editing ? (
        <VersionForm current={q.data.current} onDone={() => setEditing(false)} />
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          <p className="max-w-[75ch]">{pick(lang, q.data.current.protocolEn, q.data.current.protocolHi)}</p>
          <section>
            <h3 className="font-semibold">{t('assessment.library.bands')}</h3>
            <ul className="mt-1 text-ink-muted tabular">
              {q.data.current.plausibility.map((b, i) => (
                <li key={i}>
                  {b.sex?.join('/') ?? t('assessment.library.bandAll')},{' '}
                  {t('assessment.library.ages', { min: b.ageMin, max: b.ageMax })}: {b.min}–{b.max}{' '}
                  {q.data.current.unit}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="font-semibold">{t('assessment.library.versions')}</h3>
            <ul className="mt-1 divide-y divide-line">
              {q.data.versions.map((v) => (
                <li key={v.id} className="flex justify-between gap-3 py-1.5">
                  <span>
                    {t('assessment.library.version', { n: v.version })},{' '}
                    {t('assessment.library.from', { date: fmtDate(v.validFrom) })}
                  </span>
                  <span className="text-ink-muted tabular">
                    {t('assessment.library.used', { count: v.results })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {editor && (
            <Button className="self-start" variant="secondary" onClick={() => setEditing(true)}>
              {t('assessment.library.edit')}
            </Button>
          )}
        </div>
      )}
    </Dialog>
  );
}

function VersionForm({ current: c, onDone }: { current: TestDefinition; onDone: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState({
    nameEn: c.nameEn,
    nameHi: c.nameHi,
    protocolEn: c.protocolEn,
    protocolHi: c.protocolHi,
    equipment: c.equipment ?? '',
    attempts: String(c.attempts),
    scoringRule: c.scoringRule as string,
    typicalError: String(c.typicalError),
    reason: '',
  });
  const [bands, setBands] = useState<BandDraft[]>(c.plausibility.map(toDraft));
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const setBand = (i: number, k: keyof BandDraft) => (v: string) =>
    setBands((bs) => bs.map((b, j) => (j === i ? { ...b, [k]: k === 'sex' ? v : num(v) } : b)));

  const save = useMutation({
    mutationFn: () =>
      client.assessment.tests.save(c.testCode, {
        nameEn: f.nameEn,
        nameHi: f.nameHi,
        quality: c.quality,
        unit: c.unit,
        direction: c.direction,
        decimals: c.decimals,
        protocolEn: f.protocolEn,
        protocolHi: f.protocolHi,
        equipment: f.equipment.trim() || null,
        attempts: Number(f.attempts),
        scoringRule: f.scoringRule as TestDefinition['scoringRule'],
        plausibility: bands.map(fromDraft),
        typicalError: Number(f.typicalError),
        minAge: c.minAge,
        maxAge: c.maxAge,
        sportCodes: c.sportCodes,
        methods: c.methods,
        isGrowth: c.isGrowth,
        reason: f.reason,
      }),
    onSuccess: async (v) => {
      toast({ tone: 'success', message: t('assessment.library.saved', { n: v.version }) });
      await qc.invalidateQueries({ queryKey: ['assessment'] });
      onDone();
    },
    onError: (e) => toast({ tone: 'error', message: Object.values(problemFields(e))[0] ?? e.message }),
  });
  const errors = problemFields(save.error);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t('assessment.library.nameEn')}
          value={f.nameEn}
          onChange={set('nameEn')}
          error={errors.nameEn}
        />
        <TextField
          label={t('assessment.library.nameHi')}
          value={f.nameHi}
          onChange={set('nameHi')}
          lang="hi"
          error={errors.nameHi}
        />
      </div>
      <TextAreaField
        label={t('assessment.library.protocolEn')}
        value={f.protocolEn}
        onChange={set('protocolEn')}
        rows={4}
        error={errors.protocolEn}
      />
      <TextAreaField
        label={t('assessment.library.protocolHi')}
        value={f.protocolHi}
        onChange={set('protocolHi')}
        rows={4}
        lang="hi"
        error={errors.protocolHi}
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField
          label={t('assessment.library.attempts')}
          value={f.attempts}
          onChange={(v) => set('attempts')(num(v))}
          inputMode="numeric"
          error={errors.attempts}
        />
        <SelectField
          label={t('assessment.library.scoring')}
          value={f.scoringRule}
          onChange={set('scoringRule')}
          options={(['best', 'mean', 'last'] as const).map((r) => ({
            value: r,
            label: t(`assessment.station.rule.${r}`),
          }))}
        />
        <TextField
          label={`${t('assessment.library.typicalError')} (${c.unit})`}
          value={f.typicalError}
          onChange={(v) => set('typicalError')(num(v))}
          inputMode="numeric"
          error={errors.typicalError}
        />
      </div>
      <TextField label={t('assessment.library.equipment')} value={f.equipment} onChange={set('equipment')} />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">{t('assessment.library.bands')}</legend>
        {bands.map((b, i) => (
          <div key={i} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-6">
            <SelectField
              label={t('assessment.library.bandSex')}
              value={b.sex}
              onChange={setBand(i, 'sex')}
              options={[
                { value: '', label: t('assessment.library.bandAll') },
                { value: 'F', label: t('sex.F') },
                { value: 'M', label: t('sex.M') },
              ]}
            />
            <TextField
              label={t('assessment.library.ageFrom')}
              value={b.ageMin}
              onChange={setBand(i, 'ageMin')}
              inputMode="numeric"
            />
            <TextField
              label={t('assessment.library.ageTo')}
              value={b.ageMax}
              onChange={setBand(i, 'ageMax')}
              inputMode="numeric"
            />
            <TextField
              label={t('assessment.library.min')}
              value={b.min}
              onChange={setBand(i, 'min')}
              inputMode="numeric"
              error={errors[`plausibility.${i}.min`]}
            />
            <TextField
              label={t('assessment.library.max')}
              value={b.max}
              onChange={setBand(i, 'max')}
              inputMode="numeric"
              error={errors[`plausibility.${i}.max`]}
            />
            <Button
              type="button"
              variant="ghost"
              onClick={() => setBands((bs) => bs.filter((_, j) => j !== i))}
            >
              {t('assessment.library.removeBand')}
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="ghost"
          className="self-start"
          onClick={() =>
            setBands((bs) => [
              ...bs,
              { sex: '', ageMin: String(c.minAge), ageMax: String(c.maxAge), min: '', max: '' },
            ])
          }
        >
          {t('assessment.library.addBand')}
        </Button>
      </fieldset>
      <TextAreaField
        label={t('assessment.library.reason')}
        value={f.reason}
        onChange={set('reason')}
        rows={2}
        error={errors.reason}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending} disabled={f.reason.trim().length < 3}>
          {t('assessment.library.save')}
        </Button>
      </div>
    </form>
  );
}
