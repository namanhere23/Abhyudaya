import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { uuidv7 } from '@khel/core';
import type { CompetitionDetail } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { ErrorState } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { SelectField, TextField } from '../registry/form';
import { AthletePicker, type PickedAthlete } from './shared';

/** One bout of a head-to-head sport; a registered opponent gets the same bout from their side. */
export function BoutDialog({
  competition: c,
  onClose,
}: {
  competition: CompetitionDetail;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [athlete, setAthlete] = useState<PickedAthlete | null>(null);
  const [opponent, setOpponent] = useState<PickedAthlete | null>(null);
  const [opponentName, setOpponentName] = useState('');
  const [outcome, setOutcome] = useState<'win' | 'loss' | 'draw'>('win');
  const [score, setScore] = useState('');
  const [round, setRound] = useState('');
  const [date, setDate] = useState(c.startOn);
  const valid = !!athlete && (!!opponent || !!opponentName.trim()) && !!date;
  const save = useMutation({
    mutationFn: () =>
      client.competitions.bouts.create({
        id: uuidv7(),
        competitionId: c.id,
        athleteId: athlete!.id,
        opponentAthleteId: opponent?.id ?? null,
        opponentName: opponent ? null : opponentName.trim(),
        outcome,
        score: score.trim() || null,
        round: round.trim() || null,
        boutDate: date,
      }),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('competition.bouts.saved') });
      await qc.invalidateQueries({ queryKey: ['competitions'] });
      onClose();
    },
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('competition.bouts.record')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate()}>
            {t('competition.bouts.record')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <AthletePicker
          label={t('competition.results.athlete')}
          sportId={c.sportId}
          value={athlete}
          onChange={setAthlete}
        />
        <AthletePicker
          label={t('competition.bouts.opponentRegistered')}
          sportId={c.sportId}
          value={opponent}
          onChange={setOpponent}
        />
        {!opponent && (
          <TextField
            className="sm:col-span-2"
            label={t('competition.bouts.opponentName')}
            value={opponentName}
            onChange={setOpponentName}
          />
        )}
        <SelectField
          label={t('competition.bouts.outcome')}
          value={outcome}
          onChange={(v) => setOutcome(v as typeof outcome)}
          options={(['win', 'loss', 'draw'] as const).map((o) => ({
            value: o,
            label: t(`competition.bouts.${o}`),
          }))}
        />
        <TextField label={t('competition.bouts.score')} value={score} onChange={setScore} />
        <TextField label={t('competition.bouts.round')} value={round} onChange={setRound} />
        <TextField type="date" label={t('competition.bouts.date')} value={date} onChange={setDate} />
      </div>
      {save.isError && <ErrorState error={save.error} />}
    </Dialog>
  );
}
