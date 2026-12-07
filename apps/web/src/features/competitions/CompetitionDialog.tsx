import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { COMPETITION_LEVELS, type CompetitionLevel } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { ErrorState } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { SelectField, TextField } from '../registry/form';
import { pick, problemFields, useLang, useLookups } from '../registry/shared';

const NEEDS_DISTRICT: CompetitionLevel[] = ['institution', 'district', 'division'];

/** Add a competition (an approver in scope) or propose one (a coach or institution head). */
export function CompetitionDialog({ approver, onClose }: { approver: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const lookups = useLookups();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [f, setF] = useState({
    name: '',
    nameHi: '',
    organiser: '',
    level: 'district' as CompetitionLevel,
    sportId: '',
    districtId: '',
    startOn: '',
    endOn: '',
    venue: '',
    ageCategories: '',
  });
  const [tried, setTried] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const missing = {
    name: !f.name.trim(),
    sportId: !f.sportId,
    startOn: !f.startOn,
    endOn: !f.endOn,
    districtId: NEEDS_DISTRICT.includes(f.level) && !f.districtId,
  };
  const save = useMutation({
    mutationFn: () =>
      client.competitions.create({
        name: f.name.trim(),
        nameHi: f.nameHi.trim() || null,
        organiser: f.organiser.trim() || null,
        level: f.level,
        stream: 'open',
        sportId: f.sportId,
        districtId: f.districtId || null,
        startOn: f.startOn,
        endOn: f.endOn,
        venue: f.venue.trim() || null,
        ageCategories: f.ageCategories
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      }),
    onSuccess: async (c) => {
      toast({
        tone: 'success',
        message: c.status === 'approved' ? t('competition.form.created') : t('competition.form.proposed'),
      });
      await qc.invalidateQueries({ queryKey: ['competitions'] });
      onClose();
      void navigate(`/competitions/${c.id}`);
    },
  });
  const server = problemFields(save.error);
  const err = (k: keyof typeof missing) =>
    (tried && missing[k] ? t('competition.form.required') : undefined) ?? server[k];
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title={approver ? t('competition.add') : t('competition.propose')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              setTried(true);
              if (!Object.values(missing).some(Boolean)) save.mutate();
            }}
          >
            {approver ? t('competition.add') : t('competition.propose')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          className="sm:col-span-2"
          label={t('competition.form.name')}
          value={f.name}
          onChange={set('name')}
          error={err('name')}
          required
        />
        <TextField
          className="sm:col-span-2"
          label={t('competition.form.nameHi')}
          value={f.nameHi}
          onChange={set('nameHi')}
          lang="hi"
        />
        <SelectField
          label={t('competition.form.level')}
          value={f.level}
          onChange={set('level')}
          options={COMPETITION_LEVELS.map((l) => ({ value: l, label: t(`competition.level.${l}`) }))}
          required
        />
        <SelectField
          label={t('competition.form.sport')}
          value={f.sportId}
          onChange={set('sportId')}
          placeholder=" "
          options={(lookups.data?.sports ?? []).map((s) => ({
            value: s.id,
            label: pick(lang, s.name, s.nameHi),
          }))}
          error={err('sportId')}
          required
        />
        <SelectField
          label={t('competition.form.district')}
          hint={t('competition.form.districtHint')}
          value={f.districtId}
          onChange={set('districtId')}
          placeholder=" "
          options={(lookups.data?.districts ?? []).map((d) => ({
            value: d.id,
            label: pick(lang, d.name, d.nameHi),
          }))}
          error={err('districtId')}
          required={NEEDS_DISTRICT.includes(f.level)}
        />
        <TextField label={t('competition.form.organiser')} value={f.organiser} onChange={set('organiser')} />
        <TextField
          type="date"
          label={t('competition.form.startOn')}
          value={f.startOn}
          onChange={set('startOn')}
          error={err('startOn')}
          required
        />
        <TextField
          type="date"
          label={t('competition.form.endOn')}
          value={f.endOn}
          onChange={set('endOn')}
          error={err('endOn')}
          required
        />
        <TextField label={t('competition.form.venue')} value={f.venue} onChange={set('venue')} />
        <TextField
          label={t('competition.form.ageCategories')}
          hint={t('competition.form.ageCategoriesHint')}
          value={f.ageCategories}
          onChange={set('ageCategories')}
        />
      </div>
      {save.isError && !Object.keys(server).length && <ErrorState error={save.error} />}
    </Dialog>
  );
}
