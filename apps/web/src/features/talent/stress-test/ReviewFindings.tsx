import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReviewRun, ReviewResponseInput, SelectionFinding } from '@khel/core';
import { Button } from '../../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Field, Select, Textarea } from '../../../components/ui/fields';
import { fmtDate } from '../../../lib/format';

export function ReviewFindings({
  run,
  disabled,
  busy,
  onRespond,
}: {
  run: ReviewRun;
  disabled: boolean;
  busy: boolean;
  onRespond: (body: ReviewResponseInput) => void;
}) {
  const { t } = useTranslation();
  const order = new Map(run.advice.map((a, index) => [a.findingId, index]));
  const findings =
    run.mode === 'ai_assisted'
      ? [...run.analysis.findings].sort(
          (a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity),
        )
      : run.analysis.findings;
  return (
    <section
      aria-label={t('selectionReview.findingCount', { count: run.analysis.totalFindings })}
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          {t('selectionReview.findingCount', { count: run.analysis.totalFindings })}
        </h3>
        <span className="text-xs font-medium text-ink-muted">
          {t(run.mode === 'ai_assisted' ? 'selectionReview.aiMode' : 'selectionReview.fallbackMode')}
        </span>
      </div>
      {run.mode === 'deterministic_only' && (
        <p className="text-sm text-ink-muted">{t('selectionReview.fallbackDetail')}</p>
      )}
      {run.analysis.truncated && (
        <p role="status" className="text-sm text-ink-muted">
          {t('selectionReview.truncated', {
            shown: run.analysis.findings.length,
            total: run.analysis.totalFindings,
          })}
        </p>
      )}
      {!run.analysis.findings.length && (
        <p className="rounded-md border border-line bg-surface p-4 text-sm text-ink-muted">
          {t('selectionReview.noFindings')}
        </p>
      )}
      {findings.map((finding) => (
        <FindingCard
          key={finding.id}
          finding={finding}
          run={run}
          disabled={disabled}
          busy={busy}
          onRespond={onRespond}
        />
      ))}
    </section>
  );
}

function FindingCard({
  finding,
  run,
  disabled,
  busy,
  onRespond,
}: {
  finding: SelectionFinding;
  run: ReviewRun;
  disabled: boolean;
  busy: boolean;
  onRespond: (body: ReviewResponseInput) => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [action, setAction] = useState<ReviewResponseInput['action']>('acknowledged');
  const advice = run.advice.find((a) => a.findingId === finding.id);
  const evidence = run.candidates
    .flatMap((c) => c.evidence.map((e) => ({ ...e, candidate: c.token })))
    .filter((e) => finding.evidenceIds.includes(e.id));
  const responses = run.responses.filter((r) => r.findingId === finding.id);
  const criterion = run.rubric.criteria.find((c) => c.key === finding.criterionKey);
  const values = finding.values.map((value, index) => ({
    value,
    label:
      finding.kind === 'minimum_not_met'
        ? index === 0
          ? t('selectionReview.candidatePercentile', { candidate: finding.candidates[0] })
          : t('selectionReview.approvedMinimum')
        : t('selectionReview.candidateScore', { candidate: finding.candidates[index] }),
  }));
  return (
    <Card>
      <CardHeader
        title={t(`selectionReview.kind.${finding.kind}`)}
        description={t('selectionReview.candidates', { tokens: finding.candidates.join(' ↔ ') })}
      />
      <CardBody className="flex flex-col gap-3">
        {finding.criterionKey && (
          <p className="text-sm">
            {t('selectionReview.criterion', { key: criterion?.label ?? finding.criterionKey })}
          </p>
        )}
        {finding.values.length > 0 && (
          <dl className="grid gap-3 sm:grid-cols-2">
            {values.map(({ value, label }, index) => (
              <div key={index} className="rounded-md bg-sunken px-3 py-2">
                <dt className="text-xs text-ink-muted">{label}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{value.toFixed(2)}</dd>
              </div>
            ))}
          </dl>
        )}
        {advice && run.mode === 'ai_assisted' && (
          <div className="border-s-2 border-action bg-sunken p-3">
            <p className="mb-1 text-xs font-semibold text-action">{t('selectionReview.aiQuestion')}</p>
            <p className="text-sm leading-relaxed">{advice.explanation}</p>
          </div>
        )}
        <details className="rounded-md border border-line p-3">
          <summary className="cursor-pointer text-sm font-medium text-action">
            {t('selectionReview.evidence')}
          </summary>
          {!evidence.length && (
            <p className="mt-3 text-sm text-ink-muted">{t('selectionReview.noEvidence')}</p>
          )}
          <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-3">
            {evidence.map((e) => (
              <dl
                key={e.id}
                className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 rounded bg-sunken p-3 text-xs"
              >
                <div>
                  <dt className="text-ink-muted">{t('selectionReview.candidate')}</dt>
                  <dd className="mt-1 font-semibold">{e.candidate}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">{t('selectionReview.measuredOn')}</dt>
                  <dd className="mt-1">{fmtDate(e.measuredOn)}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">{t('selectionReview.percentile')}</dt>
                  <dd className="mt-1 tabular-nums">{e.percentile.toFixed(2)}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">{t('selectionReview.verified')}</dt>
                  <dd className="mt-1">
                    {t(e.verified ? 'selectionReview.verified' : 'selectionReview.unverified')}
                    {e.superseded ? ` · ${t('selectionReview.superseded')}` : ''}
                  </dd>
                </div>
                <div className="col-span-2 min-w-0">
                  <dt className="text-ink-muted">{t('selectionReview.basis')}</dt>
                  <dd className="mt-1 break-all">{e.basis}</dd>
                </div>
                <div className="col-span-2 min-w-0">
                  <dt className="text-ink-muted">{t('selectionReview.source')}</dt>
                  <dd className="mt-1 break-all">{e.sourceId}</dd>
                </div>
              </dl>
            ))}
          </div>
        </details>
        {responses.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-ink-muted">
              {t('selectionReview.responseHistory')} ({responses.length})
            </summary>
            <ul className="mt-2 space-y-2 text-sm">
              {responses.map((r) => (
                <li key={r.id} className="border-s border-line ps-3">
                  <p className="font-medium">
                    {t(`selectionReview.actions.${r.action}`)} · {fmtDate(r.createdAt)}
                  </p>
                  <p>{r.reason}</p>
                </li>
              ))}
            </ul>
          </details>
        )}
        <form
          className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
          onSubmit={(e) => {
            e.preventDefault();
            if (!disabled && reason.trim().length >= 5)
              onRespond({ findingId: finding.id, action, reason: reason.trim() });
          }}
        >
          <Field label={t('selectionReview.action')}>
            {({ id }) => (
              <Select
                id={id}
                disabled={disabled || busy}
                value={action}
                onChange={(e) => setAction(e.target.value as ReviewResponseInput['action'])}
              >
                {(['acknowledged', 'dismissed_with_reason', 'needs_evidence'] as const).map((a) => (
                  <option key={a} value={a}>
                    {t(`selectionReview.actions.${a}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('selectionReview.reason')} required>
            {({ id }) => (
              <Textarea
                id={id}
                disabled={disabled || busy}
                minLength={5}
                maxLength={1000}
                required
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            )}
          </Field>
          <Button
            className="sm:col-span-2 sm:justify-self-end"
            type="submit"
            variant="secondary"
            disabled={disabled || reason.trim().length < 5}
            loading={busy}
          >
            {t('selectionReview.respond')}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
