import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { pushUpReview } from '@khel/core';
import { useApp } from '../../state/AppContext';
import { Button, Card, T } from '../../components/ui';
import { fmtDate } from '../../lib/format';

export function PushUpReports({ athleteId }: { athleteId: string }) {
  const { client } = useApp();
  const { t } = useTranslation();
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [sets, setSets] = useState<
    {
      id: string;
      date: string;
      review: NonNullable<ReturnType<typeof pushUpReview>>;
    }[]
  >([]);

  async function load() {
    setState('loading');
    setSets([]);
    try {
      const videos = await client.video.list(athleteId);
      const latest = videos.filter((v) => v.testCode === 'PUSH_UPS' && v.resultId).slice(0, 2);
      const reports = await Promise.all(
        latest.map(async (v) => {
          const detail = await client.video.get(v.id);
          const analysis = detail.analyses.find((a) => a.confirmed && a.resultId === detail.resultId);
          const review = analysis && pushUpReview(detail.testCode, analysis);
          return review ? [{ id: v.id, date: v.createdAt, review }] : [];
        }),
      );
      setSets(reports.flat());
      setState('done');
    } catch {
      setState('error');
    }
  }

  return (
    <Card>
      <Button label={t('video.form.recent')} onPress={() => void load()} loading={state === 'loading'} />
      {state === 'error' && <T tone="danger">{t('video.form.retry')}</T>}
      {state === 'done' && !sets.length && <T>{t('video.form.empty')}</T>}
      {sets.map(({ id, date, review }) => (
        <Card key={id}>
          <T weight="600">{fmtDate(date)}</T>
          <T>{t('video.form.summary', { valid: review.valid, total: review.total })}</T>
          {review.pace && <T>{t('video.form.paceRange', review.pace)}</T>}
          {review.depth && <T>{t('video.form.depthRange', review.depth)}</T>}
          {review.cues.map((cue) => (
            <T key={cue.status}>{t(`video.form.${cue.status}`, { rep: cue.rep })}</T>
          ))}
          {!review.total && <T>{t('video.form.unassessable')}</T>}
          {review.coaching && (
            <>
              <T weight="600">{t('video.form.nextSet')}</T>
              <T>
                {t(`video.form.advice.${review.coaching.focus}`, {
                  valid: review.valid,
                  next: review.coaching.nextRep,
                })}
              </T>
              {review.coaching.focus !== 'progress' && (
                <T>{t(`video.form.drill.${review.coaching.focus}`)}</T>
              )}
            </>
          )}
        </Card>
      ))}
    </Card>
  );
}
