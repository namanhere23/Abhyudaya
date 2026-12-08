import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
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
  const { t } = useTranslation();
  const { client } = useSession();
  const [outlier, setOutlier] = useState(false);
  const confirm = useMutation({
    mutationFn: () => client.video.confirm(a.videoId, a.id, outlier ? { confirmedOutlier: true } : {}),
    onSuccess: onConfirmed,
  });
  const review = pushUpReview(testCode, a);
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
            {review.coaching && (
              <>
                <h4 className="font-semibold">{t('video.form.nextSet')}</h4>
                <p>
                  {t(`video.form.advice.${review.coaching.focus}`, {
                    valid: review.valid,
                    next: review.coaching.nextRep,
                  })}
                </p>
                {review.coaching.focus !== 'progress' && (
                  <p>{t(`video.form.drill.${review.coaching.focus}`)}</p>
                )}
              </>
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
