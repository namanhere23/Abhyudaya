import { useTranslation } from 'react-i18next';
import { Select } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { AthletePicker, type PickedAthlete } from '../competitions/shared';
import { useLookups } from '../registry/shared';

export interface PlayerLabel {
  athlete: PickedAthlete | null;
  hand: 'right' | 'left';
}

export interface PlayerRow {
  key: string;
  team: 'A' | 'B';
  /** A picture taken on this device during detection; never uploaded. */
  thumbnail?: string;
  /** Linked to an athlete the viewer may not see. */
  hiddenLink?: boolean;
}

/**
 * Naming the tracked players (P25): which athlete each one is (optional; it needs the athlete's video
 * consent) and their racket hand, which decides forehand from backhand.
 */
export function PlayersEditor({
  players,
  labels,
  onChange,
  sportCode,
}: {
  players: PlayerRow[];
  labels: Record<string, PlayerLabel>;
  onChange: (key: string, label: PlayerLabel) => void;
  sportCode: string;
}) {
  const { t } = useTranslation();
  const lookups = useLookups();
  const sportId = lookups.data?.sports.find((s) => s.code === sportCode)?.id;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {players.map((p) => {
        const label = labels[p.key] ?? { athlete: null, hand: 'right' as const };
        return (
          <li key={p.key} className="flex flex-wrap items-center gap-4 py-3">
            <div className="flex w-36 items-center gap-3">
              {p.thumbnail ? (
                <img
                  src={p.thumbnail}
                  alt={t('match.players.picture', { player: p.key })}
                  className="h-16 w-auto rounded"
                />
              ) : (
                <span
                  aria-hidden
                  className="flex h-16 w-10 items-center justify-center rounded bg-sunken text-xs text-ink-muted"
                >
                  {p.key}
                </span>
              )}
              <div className="flex flex-col gap-1">
                <span className="font-semibold">{p.key}</span>
                <Badge>{t(`match.team.${p.team}`)}</Badge>
              </div>
            </div>
            <div className="min-w-56 flex-1">
              {p.hiddenLink && !label.athlete ? (
                <p className="text-sm text-ink-muted">{t('match.players.hiddenLink')}</p>
              ) : (
                <AthletePicker
                  label={t('match.players.athlete', { player: p.key })}
                  value={label.athlete}
                  sportId={sportId}
                  onChange={(athlete) => onChange(p.key, { ...label, athlete })}
                />
              )}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <span>{t('match.players.hand')}</span>
              <Select
                aria-label={t('match.players.handFor', { player: p.key })}
                value={label.hand}
                onChange={(e) => onChange(p.key, { ...label, hand: e.target.value as PlayerLabel['hand'] })}
              >
                <option value="right">{t('match.hand.right')}</option>
                <option value="left">{t('match.hand.left')}</option>
              </Select>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
