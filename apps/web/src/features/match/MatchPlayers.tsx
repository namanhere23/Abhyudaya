import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { MatchDetail } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { PlayersEditor, type PlayerLabel } from './PlayersEditor';
import { fmtMetres, matchError } from './shared';

const labelsOf = (detail: MatchDetail, lang: 'en' | 'hi'): Record<string, PlayerLabel> =>
  Object.fromEntries(
    detail.participants.map((p) => [
      p.playerKey,
      {
        hand: p.handedness,
        athlete: p.athlete
          ? {
              id: p.athlete.id,
              name: pick(lang, p.athlete.name, p.athlete.nameHi),
              humanId: p.athlete.humanId,
            }
          : null,
      },
    ]),
  );

/** Movement and hits per tracked player; the maker of a draft names players and sets their hand here. */
export function MatchPlayers({ detail, name }: { detail: MatchDetail; name: (key: string) => string }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [labels, setLabels] = useState<Record<string, PlayerLabel>>(() => labelsOf(detail, lang));
  const editable = detail.mine && detail.status === 'draft';
  const save = useMutation({
    mutationFn: () =>
      client.match.relabel(
        detail.id,
        detail.participants.map((p) => ({
          playerKey: p.playerKey,
          athleteId: labels[p.playerKey]?.athlete?.id ?? null,
          handedness: labels[p.playerKey]?.hand ?? p.handedness,
        })),
      ),
    onSuccess: async (d) => {
      qc.setQueryData(['match', 'detail', d.id], d);
      await qc.invalidateQueries({ queryKey: ['match', 'list'] });
      setEditing(false);
    },
  });
  const { players, durationS } = detail.analysis;
  return (
    <Card>
      <CardHeader
        title={t('match.players.title')}
        description={t('match.players.description')}
        actions={
          editable &&
          !editing && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setLabels(labelsOf(detail, lang));
                setEditing(true);
              }}
            >
              {t('match.players.edit')}
            </Button>
          )
        }
      />
      {editing ? (
        <CardBody className="flex flex-col gap-3">
          <PlayersEditor
            players={detail.participants.map((p) => ({ key: p.playerKey, team: p.team }))}
            labels={labels}
            sportCode={detail.sportCode}
            onChange={(key, label) => setLabels((l) => ({ ...l, [key]: label }))}
          />
          {save.isError && (
            <p role="alert" className="text-sm text-danger">
              {matchError(t, save.error)}
            </p>
          )}
          <div className="flex gap-2">
            <Button loading={save.isPending} onClick={() => save.mutate()}>
              {t('match.players.saveNames')}
            </Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </CardBody>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-sunken text-xs text-ink-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('match.players.player')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('match.players.side')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('match.players.distance')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('match.players.highIntensity')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('match.players.topSpeed')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('match.players.coverage')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('match.players.tracked')}</th>
                <th className="px-3 py-2 text-end font-medium">{t('match.players.hits')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {players.map((p) => {
                const part = detail.participants.find((x) => x.playerKey === p.key);
                return (
                  <tr key={p.key}>
                    <td className="px-3 py-2">
                      <span className="font-medium">{name(p.key)}</span>
                      <span className="block text-xs text-ink-muted">
                        {[
                          name(p.key) === p.key ? null : p.key,
                          t(`match.players.handed.${p.hand}`),
                          part?.linked && !part.athlete ? t('match.players.hiddenLink') : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </td>
                    <td className="px-3 py-2">{t(`match.team.${p.team}`)}</td>
                    <td className="px-3 py-2 text-end tabular">{fmtMetres(p.movement.distanceM)}</td>
                    <td className="px-3 py-2 text-end tabular">{fmtMetres(p.movement.highIntensityM)}</td>
                    <td className="px-3 py-2 text-end tabular">{fmtNumber(p.movement.maxSpeedMs, 1)}</td>
                    <td className="px-3 py-2 text-end tabular">{fmtNumber(p.movement.coveragePct)}%</td>
                    <td className="px-3 py-2 text-end tabular">
                      {fmtNumber(durationS ? (100 * p.movement.trackedS) / durationS : 0)}%
                    </td>
                    <td className="px-3 py-2 text-end tabular">{fmtNumber(p.hits)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
