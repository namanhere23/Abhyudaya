import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PushUpAdvice } from '@khel/api-client';
import { pushUpReview } from '@khel/core';
import { useApp } from '../../state/AppContext';
import { Button, Card, T } from '../../components/ui';
import { fmtDate } from '../../lib/format';

function Coaching({ videoId, analysisId, lang }: { videoId: string; analysisId: string; lang: 'en' | 'hi' }) {
  const { client } = useApp();
  const { t } = useTranslation();
  const [advice, setAdvice] = useState<PushUpAdvice>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setFailed(false);
    void client.video.coaching(videoId, analysisId, lang).then(
      (result) => {
        if (active) setAdvice(result);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [client, videoId, analysisId, lang, attempt]);
  return (
    <>
      <T weight="600">{t('video.form.aiCoach')}</T>
      {advice ? (
        <>
          <T>{advice.observation}</T>
          <T weight="600">{t('video.form.nextSet')}</T>
          <T>{advice.nextSet}</T>
          {advice.formSteps?.length ? (
            <>
              <T weight="600">{t('video.form.formSteps')}</T>
              {advice.formSteps.map((step, index) => (
                <T key={index}>
                  {index + 1}. {step}
                </T>
              ))}
            </>
          ) : null}
          {advice.progression && (
            <>
              <T weight="600">{t('video.form.progression')}</T>
              <T>{advice.progression}</T>
            </>
          )}
          {advice.exercise && (
            <>
              <T weight="600">{t('video.form.exercise')}</T>
              <T>{advice.exercise}</T>
            </>
          )}
        </>
      ) : failed ? (
        <>
          <T>{t('video.form.coachError')}</T>
          <Button label={t('video.form.coachRetry')} onPress={() => setAttempt((n) => n + 1)} />
        </>
      ) : (
        <T>{t('video.form.coachLoading')}</T>
      )}
    </>
  );
}

export function PushUpReports({ athleteId }: { athleteId: string }) {
  const { client } = useApp();
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('hi') ? 'hi' : 'en';
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [sets, setSets] = useState<
    {
      id: string;
      analysisId: string;
      frameRate: number;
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
          return analysis && review
            ? [
                {
                  analysisId: analysis.id,
                  frameRate: analysis.frameRate,
                  id: v.id,
                  date: v.createdAt,
                  review,
                },
              ]
            : [];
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
      {sets.map(({ id, analysisId, date, frameRate, review }) => (
        <Card key={id}>
          <T weight="600">{fmtDate(date)}</T>
          <T>{t('video.form.summary', { valid: review.valid, total: review.total })}</T>
          {review.pace && <T>{t('video.form.paceRange', review.pace)}</T>}
          {review.depth && <T>{t('video.form.depthRange', review.depth)}</T>}
          <T weight="600">{t('video.form.alignmentTitle')}</T>
          {review.alignment ? (
            <>
              <T>{t('video.form.coverage', review.alignment)}</T>
              {review.alignment.assessedReps < review.total && <T>{t('video.form.limitedView')}</T>}
              {review.alignment.assessedReps > 0 && !review.alignment.findings.length && (
                <T>{t('video.form.noOffset')}</T>
              )}
              {review.alignment.findings.map((f) => (
                <T key={f.peakFrame}>
                  {t(`video.form.${f.kind}`, {
                    rep: f.rep,
                    start: (f.startFrame / frameRate).toFixed(2),
                    end: (f.endFrame / frameRate).toFixed(2),
                  })}
                </T>
              ))}
            </>
          ) : (
            <T>{t('video.form.oldAlignment')}</T>
          )}
          {review.cues.map((cue) => (
            <T key={cue.status}>{t(`video.form.${cue.status}`, { rep: cue.rep })}</T>
          ))}
          {!review.total && <T>{t('video.form.unassessable')}</T>}
          {!!review.total && (
            <Coaching key={analysisId + lang} videoId={id} analysisId={analysisId} lang={lang} />
          )}
        </Card>
      ))}
    </Card>
  );
}
