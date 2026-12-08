import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery } from '@tanstack/react-query';
import { pushUpReview } from '@khel/core';
import { ApiError, type VideoAnalysis } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { Checkbox } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { UNIT, errorMessage } from './shared';

/** What the analysis found, the details behind it, and confirmation into a result (FR-VID-05). */
export function MeasurementCard({
  a,
  testCode,
  onFrame,
  onConfirmed,
}: {
  a: VideoAnalysis;
  testCode: string;
  onFrame?: (frame: number) => void;
  onConfirmed: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { client } = useSession();
  const [outlier, setOutlier] = useState(false);
  const confirm = useMutation({
    mutationFn: () => client.video.confirm(a.videoId, a.id, outlier ? { confirmedOutlier: true } : {}),
    onSuccess: onConfirmed,
  });
  const review = pushUpReview(testCode, a);
  const lang = i18n.language.startsWith('hi') ? 'hi' : 'en';
  const advice = useQuery({
    queryKey: ['push-up-coaching', a.videoId, a.id, lang],
    queryFn: () => client.video.coaching(a.videoId, a.id, lang),
    enabled: !!review?.total,
    retry: false,
    staleTime: Infinity,
  });
  const o = a.outputs as {
    best?: { flightMs: number };
    count?: number;
    partial?: number;
    invalid?: number;
    splitsMs?: number[];
  };
  const detail =
    a.kind === 'jump' && o.best
      ? t('video.flight', { ms: fmtNumber(o.best.flightMs, 1) })
      : a.kind === 'reps'
        ? t('video.reps', { count: o.count ?? 0, partial: o.partial ?? 0, invalid: o.invalid ?? 0 })
        : t('video.splits', {
            splits: (o.splitsMs ?? []).map((s) => `${fmtNumber(s / 1000, 2)} s`).join(', '),
          });
  const error = confirm.error instanceof ApiError ? errorMessage(t, confirm.error) : null;
  const refused =
    confirm.error instanceof ApiError &&
    ['big_change', 'implausible'].includes(confirm.error.problem?.code ?? '');

  if (!a.confirmed && a.kind === 'reps' && Array.isArray(a.outputs.reps) && !a.outputs.reps.length)
    return (
      <Card>
        <CardBody>{t('video.errors.no_rep_cycle')}</CardBody>
      </Card>
    );
  return (
    <Card>
      <CardBody className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline gap-3">
          <p className="text-2xl font-semibold tabular-nums">
            {t('video.result', { value: fmtNumber(a.value, a.kind === 'reps' ? 0 : 2), unit: UNIT[a.kind] })}
          </p>
          <Badge>{t('video.confidence', { pct: Math.round(a.confidence * 100) })}</Badge>
          {a.confirmed && <Badge tone="insight">{t('video.confirmed')}</Badge>}
        </div>
        <p className="text-sm text-ink-muted">{detail}</p>
        {review && (
          <section className="grid gap-2">
            <h3 className="font-semibold">{t('video.form.title')}</h3>
            <p>{t('video.form.summary', { valid: review.valid, total: review.total })}</p>
            {review.pace && <p>{t('video.form.paceRange', review.pace)}</p>}
            {review.depth && <p>{t('video.form.depthRange', review.depth)}</p>}
            <h4 className="font-semibold">{t('video.form.alignmentTitle')}</h4>
            {review.alignment ? (
              <>
                <p>{t('video.form.coverage', review.alignment)}</p>
                {review.alignment.assessedReps < review.total && <p>{t('video.form.limitedView')}</p>}
                {review.alignment.assessedReps > 0 && !review.alignment.findings.length && (
                  <p>{t('video.form.noOffset')}</p>
                )}
                {review.alignment.findings.map((f) => (
                  <div key={f.peakFrame}>
                    <p>
                      {t(`video.form.${f.kind}`, {
                        rep: f.rep,
                        start: fmtNumber(f.startFrame / a.frameRate, 2),
                        end: fmtNumber(f.endFrame / a.frameRate, 2),
                      })}
                    </p>
                    {onFrame && (
                      <Button variant="ghost" onClick={() => onFrame(f.peakFrame)}>
                        {t('video.form.show', { seconds: fmtNumber(f.peakFrame / a.frameRate, 2) })}
                      </Button>
                    )}
                  </div>
                ))}
              </>
            ) : (
              <p>{t('video.form.oldAlignment')}</p>
            )}
            {review.cues.map((cue) => (
              <div key={cue.status}>
                <p>{t(`video.form.${cue.status}`, { rep: cue.rep })}</p>
                {onFrame && (
                  <Button variant="ghost" onClick={() => onFrame(cue.frame)}>
                    {t('video.form.show', { seconds: fmtNumber(cue.frame / a.frameRate, 2) })}
                  </Button>
                )}
              </div>
            ))}
            {!review.total && <p>{t('video.form.unassessable')}</p>}
            {!!review.total && (
              <div aria-live="polite" className="grid gap-2">
                <h4 className="font-semibold">{t('video.form.aiCoach')}</h4>
                {advice.isPending && <p>{t('video.form.coachLoading')}</p>}
                {advice.isError && (
                  <>
                    <p>{t('video.form.coachError')}</p>
                    <Button variant="secondary" onClick={() => void advice.refetch()}>
                      {t('video.form.coachRetry')}
                    </Button>
                  </>
                )}
                {advice.data && (
                  <>
                    <p>{advice.data.observation}</p>
                    <h5 className="font-semibold">{t('video.form.nextSet')}</h5>
                    <p>{advice.data.nextSet}</p>
                    {advice.data.formSteps?.length ? (
                      <>
                        <h5 className="font-semibold">{t('video.form.formSteps')}</h5>
                        <ol className="list-decimal space-y-1 pl-5">
                          {advice.data.formSteps.map((step, index) => (
                            <li key={index}>{step}</li>
                          ))}
                        </ol>
                      </>
                    ) : null}
                    {advice.data.progression && (
                      <>
                        <h5 className="font-semibold">{t('video.form.progression')}</h5>
                        <p>{advice.data.progression}</p>
                      </>
                    )}
                    {advice.data.exercise && (
                      <>
                        <h5 className="font-semibold">{t('video.form.exercise')}</h5>
                        <p>{advice.data.exercise}</p>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        )}
        {!a.confirmed && (
          <>
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            {refused && (
              <Checkbox checked={outlier} onCheckedChange={setOutlier} label={t('video.confirmOutlier')} />
            )}
            <div>
              <Button
                onClick={() => confirm.mutate()}
                loading={confirm.isPending}
                disabled={refused && !outlier}
              >
                {t('video.confirm')}
              </Button>
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
