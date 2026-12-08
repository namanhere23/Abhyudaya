import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ChevronDown, CircleCheck, ListChecks, Plus, Target, Video } from 'lucide-react';
import type { ChallengeBoard, CueId, PushUpChallenge } from '@khel/core';
import { ApiError } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/fields';
import { ErrorState } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { fmtDateTime } from '../../lib/format';
import { ChallengeResult } from './ChallengeResult';
import { ChallengeVoice } from './ChallengeVoice';

type Recording = ChallengeBoard['recordings'][number];
function recordingName(r: Recording) {
  const recordedAt = new Date(r.createdAt);
  return `${fmtDateTime(recordedAt)}:${String(recordedAt.getUTCSeconds()).padStart(2, '0')}`;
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
  const { t } = useTranslation();
  const qc = useQueryClient();
  const key = ['breakthrough', athlete, portal];
  const headingId = useId();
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
  const challenge =
    board.challenges.find((e) => e.id === selected) ??
    board.challenges.find((e) => e.state === 'approved') ??
    board.challenges[0];
  if (portal && !challenge) return null;
  const baselineControls = (
    <div className="grid min-w-0 gap-3">
      {baseline ? (
        <>
          <label className="grid min-w-0 max-w-lg gap-1.5 text-sm font-medium">
            {t('bt.baseline')}
            <Select
              aria-label={t('bt.baseline')}
              value={baseline.analysisId}
              onChange={(e) => setChoice(e.target.value)}
            >
              {available.map((r) => (
                <option key={r.analysisId} value={r.analysisId}>
                  {recordingName(r)} · {t('bt.attempts', { count: r.attempts })}
                </option>
              ))}
            </Select>
          </label>
          <Button
            className="justify-self-start"
            loading={propose.isPending}
            onClick={() => propose.mutate(baseline.analysisId)}
          >
            {t('bt.investigate')}
          </Button>
        </>
      ) : (
        <p>{t('bt.newBaseline')}</p>
      )}
      <p className="text-sm text-ink-muted">{t('bt.keep')}</p>
      {onRecord && (
        <Button className="justify-self-start" variant="secondary" onClick={onRecord}>
          {t('bt.record')}
        </Button>
      )}
    </div>
  );
  return (
    <Card aria-labelledby={headingId} className="@container">
      <CardHeader
        title={
          <span id={headingId} className="flex items-center gap-2.5">
            <Target aria-hidden size={20} className="text-action" />
            {t('bt.title')}
          </span>
        }
        description={challenge ? undefined : t('bt.intro')}
      />
      <CardBody className="grid min-w-0 gap-4">
        {board.challenges.length > 1 && (
          <label className="grid min-w-0 max-w-lg gap-1.5 text-sm font-medium">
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
            onRecord={onRecord}
            refresh={() => qc.invalidateQueries({ queryKey: key })}
          />
        )}
        {challenge?.state === 'evaluated' && !portal && can('video.capture') && (
          <Button
            className="h-auto min-h-10 whitespace-normal sm:justify-self-start"
            variant="secondary"
            loading={propose.isPending}
            onClick={() => propose.mutate(challenge.trials.at(-1)!.analysisId)}
          >
            {t('bt.nextChallenge')}
          </Button>
        )}
        {!portal &&
          can('video.capture') &&
          (challenge ? (
            <details className="group min-w-0 border-t border-line pt-2">
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-sm font-medium text-action hover:underline [&::-webkit-details-marker]:hidden">
                <Plus aria-hidden size={16} />
                {t('bt.newChallenge')}
                <ChevronDown
                  size={16}
                  aria-hidden
                  className="ms-auto transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="pt-2">{baselineControls}</div>
            </details>
          ) : (
            baselineControls
          ))}
        {propose.isError && (
          <p role="alert" className="text-sm text-danger">
            {t('bt.needEvidence')}
          </p>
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
  onRecord,
  refresh,
}: {
  athlete: string;
  portal: boolean;
  entry: PushUpChallenge;
  board: ChallengeBoard;
  onRecord?: () => void;
  refresh: () => Promise<void>;
}) {
  const { client, me, can } = useSession();
  const { t } = useTranslation();
  const answerGroup = useId();
  const [cue, setCue] = useState<CueId>(e.selected ?? e.suggested),
    [follow, setFollow] = useState(''),
    [answer, setAnswer] = useState<{ analysisId: string; tried: boolean } | null>(null);
  const decide = useMutation({
    mutationFn: (c: CueId | null) => client.video.decideChallenge(athlete, e.id, c),
    onSuccess: refresh,
  });
  const evaluate = useMutation({
    mutationFn: (response: { analysisId: string; tried: boolean }) =>
      client.video.evaluateChallenge(athlete, e.id, response.analysisId, response.tried),
    onSuccess: async () => {
      setAnswer(null);
      await refresh();
    },
  });
  const candidates = board.recordings.filter(
    (r) =>
      e.approvedAt &&
      r.createdAt > e.approvedAt &&
      r.videoId !== e.videoId &&
      !e.trials.some((x) => x.analysisId === r.analysisId),
  );
  const next = candidates.find((r) => r.analysisId === follow) ?? candidates[0];
  const currentAnswer = answer?.analysisId === next?.analysisId ? answer : null;
  const actual = e.selected ?? e.suggested,
    option = e.options.find((o) => o.cue === actual)!;
  const repText = option.reps.slice(0, 12).join(', ') + (option.reps.length > 12 ? '…' : '');
  const trial = e.trials.at(-1);
  const cueText = t('bt.cues.' + actual);
  const memory = board.challenges.filter(
    (h) =>
      h.id !== e.id &&
      h.createdAt < e.createdAt &&
      h.selected === actual &&
      h.state === 'evaluated' &&
      h.trials.at(-1)?.tried,
  );
  const improved = memory.filter((h) => h.trials.at(-1)?.comparison.outcome === 'improved').length;
  const cuePanel = (
    <div className="grid min-w-0 gap-2.5 rounded-card border-s-[3px] border-action bg-action-soft px-4 py-3.5">
      {e.state !== 'evaluated' && (
        <h3 aria-live="polite" className="flex items-center gap-2 text-sm font-semibold text-action">
          {e.state === 'approved' ? (
            <CircleCheck aria-hidden size={16} />
          ) : (
            <ListChecks aria-hidden size={16} />
          )}
          {t('bt.state.' + e.state)}
        </h3>
      )}
      <p className="max-w-prose text-base font-semibold leading-relaxed text-ink">{cueText}</p>
      <p className="text-sm text-ink-muted">{t('bt.evidence', { reps: repText })}</p>
      {!!memory.length && (
        <p className="text-sm text-ink-muted">{t('bt.memory', { count: memory.length, improved })}</p>
      )}
      {e.state === 'proposed' && <p className="text-sm text-ink-muted">{t('bt.source.' + e.source)}</p>}
      {e.state !== 'dismissed' && (
        <div>
          <ChallengeVoice text={cueText} />
        </div>
      )}
    </div>
  );
  return (
    <section className="grid min-w-0 gap-4">
      {trial && (
        <ChallengeResult
          key={trial.analysisId}
          athlete={athlete}
          portal={portal}
          challenge={e}
          model={board.poseModel}
        />
      )}
      <div
        className={
          e.state === 'approved' && !portal && can('video.capture')
            ? 'grid min-w-0 items-start gap-4 @3xl:grid-cols-2 @3xl:gap-6'
            : 'grid min-w-0 gap-4'
        }
      >
        {e.state === 'evaluated' ? (
          <details className="group">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 text-sm font-medium text-action hover:underline [&::-webkit-details-marker]:hidden">
              {t('bt.reviewCue')}
              <ChevronDown aria-hidden size={16} className="transition-transform group-open:rotate-180" />
            </summary>
            {cuePanel}
          </details>
        ) : (
          cuePanel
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
            <div className="grid min-w-0 gap-3">
              <h3 className="text-base font-semibold text-ink">{t('bt.readyFollowup')}</h3>
              <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                {t('bt.followup')}
                <Select
                  value={next.analysisId}
                  disabled={evaluate.isPending}
                  onChange={(v) => {
                    setFollow(v.target.value);
                    setAnswer(null);
                  }}
                >
                  {candidates.map((r) => (
                    <option key={r.analysisId} value={r.analysisId}>
                      {recordingName(r)} · {t('bt.attempts', { count: r.attempts })}
                    </option>
                  ))}
                </Select>
              </label>
              <fieldset className="min-w-0" disabled={evaluate.isPending}>
                <legend className="mb-1.5 text-sm font-medium">{t('bt.tried')}</legend>
                <div className="flex gap-2">
                  {[true, false].map((tried) => (
                    <label
                      key={String(tried)}
                      className="flex min-h-10 cursor-pointer items-center gap-2 rounded-input border border-line-strong bg-surface px-3 text-sm font-medium has-checked:border-action has-checked:bg-action-soft has-checked:text-action has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
                    >
                      <input
                        type="radio"
                        name={answerGroup}
                        checked={currentAnswer?.tried === tried}
                        onChange={() => setAnswer({ analysisId: next.analysisId, tried })}
                        className="size-4 accent-action"
                      />
                      {t(tried ? 'bt.yes' : 'bt.no')}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Button
                className="w-full sm:w-fit"
                icon={<ArrowRight aria-hidden size={16} />}
                loading={evaluate.isPending}
                disabled={!currentAnswer}
                onClick={() => currentAnswer && evaluate.mutate(currentAnswer)}
              >
                {t('bt.evaluate')}
              </Button>
            </div>
          ) : (
            <div className="grid min-w-0 content-start gap-2">
              <h3 className="text-base font-semibold">{t('bt.waitingFollowup')}</h3>
              <p className="text-sm text-ink-muted">{t('bt.newFollowup')}</p>
              {onRecord && (
                <Button
                  icon={<Video aria-hidden size={16} />}
                  className="mt-1 w-full sm:w-fit"
                  onClick={onRecord}
                >
                  {t('bt.addFollowup')}
                </Button>
              )}
              <p className="text-sm text-ink-muted">{t('bt.keep')}</p>
            </div>
          ))}
      </div>
      {(evaluate.isError || decide.isError) && (
        <ErrorState error={evaluate.error ?? decide.error} onRetry={() => void refresh()} />
      )}
    </section>
  );
}
