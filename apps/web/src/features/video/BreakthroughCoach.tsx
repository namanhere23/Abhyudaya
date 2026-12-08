import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { challengeCaption, type ChallengeBoard, type CueId, type PushUpChallenge } from '@khel/core';
import { ApiError } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/fields';
import { ErrorState } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { fmtDateTime } from '../../lib/format';
import { BreakthroughReplay } from './BreakthroughReplay';
import { ChallengeVoice } from './ChallengeVoice';

type Recording = ChallengeBoard['recordings'][number];
function recordingName(r: Recording, lang: string) {
  return new Date(r.createdAt).toLocaleString(lang, {
    dateStyle: 'short',
    timeStyle: 'medium',
    timeZone: 'Asia/Kolkata',
  });
}
export function BreakthroughCoach({
  athlete,
  portal = false,
  onRecord,
}: {
  athlete: string;
  portal?: boolean;
  onRecord?: () => void;
}) {
  const { client, can } = useSession();
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const key = ['breakthrough', athlete, portal];
  const q = useQuery({
    queryKey: key,
    queryFn: () => client.video.challenges(athlete, portal),
    retry: false,
  });
  const [choice, setChoice] = useState(''),
    [selected, setSelected] = useState('');
  const propose = useMutation({
    mutationFn: (id: string) => client.video.propose(athlete, id),
    onSuccess: async (r) => {
      setSelected(r.id);
      await qc.invalidateQueries({ queryKey: key });
    },
  });
  if (q.isPending) return null;
  if (q.isError) {
    if (q.error instanceof ApiError && q.error.problem?.code === 'consent_required') return null;
    return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  }
  const board = q.data;
  const available = board.recordings.filter(
    (r) => !board.challenges.some((e) => e.baselineId === r.analysisId),
  );
  const baseline = available.find((r) => r.analysisId === choice) ?? available[0];
  const challenge = board.challenges.find((e) => e.id === selected) ?? board.challenges[0];
  if (portal && !challenge) return null;
  return (
    <Card>
      <CardHeader title={t('bt.title')} description={t('bt.intro')} />
      <CardBody className="grid gap-4">
        {!portal && !!can('video.capture') && (
          <div className="grid gap-2">
            {baseline ? (
              <>
                <label>
                  {t('bt.baseline')}
                  <Select
                    aria-label={t('bt.baseline')}
                    value={baseline.analysisId}
                    onChange={(e) => setChoice(e.target.value)}
                  >
                    {available.map((r) => (
                      <option key={r.analysisId} value={r.analysisId}>
                        {recordingName(r, i18n.language)} · {t('bt.attempts', { count: r.attempts })}
                      </option>
                    ))}
                  </Select>
                </label>
                <Button loading={propose.isPending} onClick={() => propose.mutate(baseline.analysisId)}>
                  {t('bt.investigate')}
                </Button>
              </>
            ) : (
              <p>{t('bt.newBaseline')}</p>
            )}
            {propose.isError && <p role="alert">{t('bt.needEvidence')}</p>}
            <p className="text-sm text-ink-muted">{t('bt.keep')}</p>
            {onRecord && (
              <Button variant="secondary" onClick={onRecord}>
                {t('bt.record')}
              </Button>
            )}
          </div>
        )}
        {board.challenges.length > 1 && (
          <label>
            {t('bt.history')}
            <Select value={challenge?.id} onChange={(e) => setSelected(e.target.value)}>
              {board.challenges.map((e) => (
                <option key={e.id} value={e.id}>
                  {fmtDateTime(e.createdAt)} · {t('bt.state.' + e.state)}
                </option>
              ))}
            </Select>
          </label>
        )}
        {challenge && (
          <Experiment
            key={challenge.id}
            athlete={athlete}
            portal={portal}
            entry={challenge}
            board={board}
            refresh={() => qc.invalidateQueries({ queryKey: key })}
          />
        )}
        {challenge?.state === 'evaluated' && !portal && can('video.capture') && (
          <Button
            variant="secondary"
            loading={propose.isPending}
            onClick={() => propose.mutate(challenge.trials.at(-1)!.analysisId)}
          >
            {t('bt.nextChallenge')}
          </Button>
        )}
      </CardBody>
    </Card>
  );
}
function Experiment({
  athlete,
  portal,
  entry: e,
  board,
  refresh,
}: {
  athlete: string;
  portal: boolean;
  entry: PushUpChallenge;
  board: ChallengeBoard;
  refresh: () => Promise<void>;
}) {
  const { client, me, can } = useSession();
  const { t, i18n } = useTranslation();
  const [cue, setCue] = useState<CueId>(e.selected ?? e.suggested),
    [follow, setFollow] = useState(''),
    [tried, setTried] = useState(''),
    [showReplay, setShowReplay] = useState(false);
  const decide = useMutation({
    mutationFn: (c: CueId | null) => client.video.decideChallenge(athlete, e.id, c),
    onSuccess: refresh,
  });
  const evaluate = useMutation({
    mutationFn: (id: string) => client.video.evaluateChallenge(athlete, e.id, id, tried === 'yes'),
    onSuccess: refresh,
  });
  const candidates = board.recordings.filter(
    (r) =>
      e.approvedAt &&
      r.createdAt > e.approvedAt &&
      r.videoId !== e.videoId &&
      !e.trials.some((x) => x.analysisId === r.analysisId),
  );
  const next = candidates.find((r) => r.analysisId === follow) ?? candidates[0];
  const actual = e.selected ?? e.suggested,
    option = e.options.find((o) => o.cue === actual)!;
  const repText = option.reps.slice(0, 12).join(', ') + (option.reps.length > 12 ? '…' : '');
  const trial = e.trials.at(-1);
  const cueText = t('bt.cues.' + actual);
  const caption = trial
    ? [
        t('bt.outcome.' + trial.comparison.outcome),
        t('bt.metric.' + actual),
        ...challengeCaption(trial).map((s) => t('bt.' + s.key, s.params)),
      ].join(' ')
    : '';
  const memory = board.challenges.filter(
    (h) =>
      h.id !== e.id &&
      h.createdAt < e.createdAt &&
      h.selected === actual &&
      h.state === 'evaluated' &&
      h.trials.at(-1)?.tried,
  );
  const improved = memory.filter((h) => h.trials.at(-1)?.comparison.outcome === 'improved').length;
  return (
    <section className="grid gap-3 border-t border-line pt-3">
      <h4 className="font-semibold">{t('bt.state.' + e.state)}</h4>
      <p>
        {t('bt.metric.' + actual)} {t('bt.evidence', { reps: repText })}
      </p>
      <p>{cueText}</p>
      {!!memory.length && <p>{t('bt.memory', { count: memory.length, improved })}</p>}
      {e.state === 'proposed' && <p className="text-sm text-ink-muted">{t('bt.source.' + e.source)}</p>}
      {e.state !== 'dismissed' && (
        <div>
          <ChallengeVoice text={cueText} />
        </div>
      )}
      {!portal && e.state === 'proposed' && me?.position.role === 'coach' && (
        <div className="flex flex-wrap items-end gap-2">
          <label>
            {t('bt.cue')}
            <Select value={cue} onChange={(v) => setCue(v.target.value as CueId)}>
              {e.options.map((o) => (
                <option key={o.cue} value={o.cue}>
                  {t('bt.metric.' + o.cue)}
                </option>
              ))}
            </Select>
          </label>
          {cue !== actual && <p>{t('bt.cues.' + cue)}</p>}
          <Button loading={decide.isPending} onClick={() => decide.mutate(cue)}>
            {t('bt.approve')}
          </Button>
          <Button variant="ghost" disabled={decide.isPending} onClick={() => decide.mutate(null)}>
            {t('bt.dismiss')}
          </Button>
        </div>
      )}
      {e.state === 'approved' &&
        !portal &&
        can('video.capture') &&
        (next ? (
          <div className="grid gap-2">
            <label>
              {t('bt.followup')}
              <Select value={next.analysisId} onChange={(v) => setFollow(v.target.value)}>
                {candidates.map((r) => (
                  <option key={r.analysisId} value={r.analysisId}>
                    {recordingName(r, i18n.language)} · {t('bt.attempts', { count: r.attempts })}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              {t('bt.tried')}
              <Select value={tried} onChange={(v) => setTried(v.target.value)}>
                <option value="">{t('bt.choose')}</option>
                <option value="yes">{t('bt.yes')}</option>
                <option value="no">{t('bt.no')}</option>
              </Select>
            </label>
            <Button
              loading={evaluate.isPending}
              disabled={!tried}
              onClick={() => evaluate.mutate(next.analysisId)}
            >
              {t('bt.evaluate')}
            </Button>
          </div>
        ) : (
          <p>{t('bt.newFollowup')}</p>
        ))}
      {(evaluate.isError || decide.isError) && (
        <ErrorState error={evaluate.error ?? decide.error} onRetry={() => void refresh()} />
      )}
      {trial && (
        <>
          <h4 className="font-semibold">{t('bt.result')}</h4>
          <p>{caption}</p>
          {!!trial.comparison.attempts?.length && (
            <details>
              <summary>{t('bt.byRep')}</summary>
              <table className="w-full text-start text-sm">
                <thead>
                  <tr>
                    {['rep', 'baseline', 'followup'].map((k) => (
                      <th className="text-start" key={k}>
                        {t('bt.' + k)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {trial.comparison.attempts.map((a) => (
                    <tr key={a.rep}>
                      <th scope="row" className="text-start">
                        {a.rep}
                        {a.differentDepth && ' · ' + t('bt.differentDepth')}
                      </th>
                      {[a.before, a.after].map((v, i) => (
                        <td key={i}>{t(v === null ? 'bt.unassessed' : v ? 'bt.flag' : 'bt.inTarget')}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
          {trial.comparison.example ? (
            <>
              <Button variant="secondary" onClick={() => setShowReplay((v) => !v)}>
                {t(showReplay ? 'bt.close' : 'bt.replay')}
              </Button>
              {showReplay && (
                <BreakthroughReplay
                  athlete={athlete}
                  portal={portal}
                  challenge={e}
                  caption={caption}
                  model={board.poseModel}
                />
              )}
            </>
          ) : (
            <ChallengeVoice text={caption} />
          )}
        </>
      )}
    </section>
  );
}
