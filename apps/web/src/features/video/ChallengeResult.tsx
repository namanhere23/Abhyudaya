import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, CircleCheck, ListFilter, Play } from 'lucide-react';
import { challengeCaption, type ChallengeBoard, type PushUpChallenge } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { BreakthroughReplay } from './BreakthroughReplay';
import { ChallengeVoice } from './ChallengeVoice';

export function ChallengeResult({
  challenge,
  athlete,
  portal,
  model,
}: {
  challenge: PushUpChallenge;
  athlete: string;
  portal: boolean;
  model: ChallengeBoard['poseModel'];
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const trial = challenge.trials.at(-1);
  if (!trial || !challenge.selected) return null;
  const comparison = trial.comparison;
  const comparable = comparison.outcome !== 'inconclusive';
  const outcome = t('bt.outcome.' + comparison.outcome);
  const metric = t('bt.metric.' + challenge.selected);
  const segments = challengeCaption(trial);
  const caption = [outcome, metric, ...segments.map((s) => t('bt.' + s.key, s.params))].join(' ');
  const stats = [
    { key: 'matchedAttempts', value: comparison.matched },
    { key: 'flaggedBefore', value: comparison.before },
    { key: 'flaggedAfter', value: comparison.after },
  ];
  return (
    <section aria-label={t('bt.result')} className="grid min-w-0 gap-3">
      <div>
        <p className="mb-1 flex items-center gap-2 text-sm font-semibold text-action">
          {comparable ? <CircleCheck aria-hidden size={16} /> : <ListFilter aria-hidden size={16} />}
          {t(comparable ? 'bt.state.evaluated' : 'bt.result')}
        </p>
        <h3 className="text-xl font-semibold leading-snug text-ink">{outcome}</h3>
        <p className="mt-1 text-sm text-ink-muted">{metric}</p>
      </div>
      {comparable && (
        <dl className="grid max-w-xl grid-cols-3 divide-x divide-line rounded-card border border-line bg-page py-3">
          {stats.map(({ key, value }) => (
            <div key={key} className="grid content-start gap-1 px-2.5 sm:px-4">
              <dt className="text-xs font-medium leading-snug text-ink-muted">{t('bt.' + key)}</dt>
              <dd className="order-first text-2xl font-semibold tabular-nums leading-none text-ink">
                {value.toLocaleString(i18n.language)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {segments
        .filter((s) => s.key !== 'counts')
        .map((s) => (
          <p key={s.key} className="text-sm text-ink-muted">
            {t('bt.' + s.key, s.params)}
          </p>
        ))}
      {comparison.example ? (
        <>
          <Button
            className="w-full sm:w-fit"
            icon={<Play aria-hidden size={16} />}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {t(open ? 'bt.close' : 'bt.replay')}
          </Button>
          {open && (
            <BreakthroughReplay
              athlete={athlete}
              portal={portal}
              challenge={challenge}
              caption={caption}
              model={model}
            />
          )}
        </>
      ) : (
        <div>
          <ChallengeVoice text={caption} />
        </div>
      )}
      {!!comparison.attempts?.length && (
        <details className="group min-w-0">
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-sm font-medium text-action hover:underline [&::-webkit-details-marker]:hidden">
            {t('bt.byRep')}
            <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />
          </summary>
          <table className="w-full text-start text-sm">
            <thead className="bg-sunken text-ink-muted">
              <tr>
                {['rep', 'baseline', 'followup'].map((k) => (
                  <th className="px-2 py-2 text-start font-medium" key={k} scope="col">
                    {t('bt.' + k)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparison.attempts.map((a) => (
                <tr key={a.rep} className="border-b border-line">
                  <th scope="row" className="px-2 py-2 text-start font-medium">
                    {a.rep}
                    {a.differentDepth && ' · ' + t('bt.differentDepth')}
                  </th>
                  {[a.before, a.after].map((v, i) => (
                    <td className="px-2 py-2" key={i}>
                      {t(v === null ? 'bt.unassessed' : v ? 'bt.flag' : 'bt.inTarget')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}
