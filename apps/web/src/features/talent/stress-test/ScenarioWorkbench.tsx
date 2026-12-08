import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ReviewRun } from '@khel/core';
import { Button } from '../../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Field, Input } from '../../../components/ui/fields';
import { ErrorState } from '../../../components/ui/states';
import { useSession } from '../../../lib/session';

export function ScenarioWorkbench({
  selectionId,
  run,
  disabled,
}: {
  selectionId: string;
  run: ReviewRun;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const original = Object.fromEntries(run.rubric.criteria.map((c) => [c.key, c.weight]));
  const [weights, setWeights] = useState(original);
  const [attempted, setAttempted] = useState(false);
  const total = Object.values(weights).reduce((sum, n) => sum + n, 0);
  const valid =
    Math.abs(total - 1) < 1e-8 &&
    run.rubric.criteria.every(
      (c) =>
        Number.isFinite(weights[c.key]) && weights[c.key]! >= c.minWeight && weights[c.key]! <= c.maxWeight,
    );
  const scenario = useMutation({
    mutationFn: () => client.selections.reviewScenario(selectionId, run.id, weights),
  });
  return (
    <Card>
      <CardHeader title={t('selectionReview.scenario')} description={t('selectionReview.scenarioIntro')} />
      <CardBody className="flex flex-col gap-4">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setAttempted(true);
            if (valid && !disabled) scenario.mutate();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {run.rubric.criteria.map((c) => (
              <Field
                key={c.key}
                label={`${c.label} — ${t('selectionReview.weight')}`}
                hint={`${(c.minWeight * 100).toFixed(1)}–${(c.maxWeight * 100).toFixed(1)}%`}
              >
                {({ id, describedBy }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    type="number"
                    step="any"
                    min={c.minWeight * 100}
                    max={c.maxWeight * 100}
                    disabled={disabled || scenario.isPending}
                    value={Number.isFinite(weights[c.key]) ? Number((weights[c.key]! * 100).toFixed(8)) : ''}
                    onChange={(e) => {
                      setWeights((old) => ({ ...old, [c.key]: e.target.valueAsNumber / 100 }));
                      scenario.reset();
                    }}
                  />
                )}
              </Field>
            ))}
          </div>
          <p className="text-sm tabular-nums">
            {t('selectionReview.weightTotal', {
              value: Number.isFinite(total) ? (total * 100).toFixed(2) : '—',
            })}
          </p>
          {attempted && !valid && (
            <p role="alert" className="text-sm text-danger">
              {t('selectionReview.scenarioInvalid')}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={disabled} loading={scenario.isPending}>
              {t('selectionReview.compare')}
            </Button>
            <Button
              variant="secondary"
              disabled={scenario.isPending}
              onClick={() => {
                setWeights(original);
                scenario.reset();
                setAttempted(false);
              }}
            >
              {t('selectionReview.reset')}
            </Button>
          </div>
        </form>
        {scenario.error && <ErrorState error={scenario.error} />}
        <div className="overflow-x-auto rounded-md border border-line">
          <table className="w-full text-start text-sm">
            <caption className="sr-only">{t('selectionReview.scenario')}</caption>
            <thead className="bg-sunken text-ink-muted">
              <tr>
                {[
                  t('selectionReview.candidate'),
                  t('selectionReview.baseline'),
                  t('selectionReview.hypothetical'),
                  t('selectionReview.difference'),
                ].map((label) => (
                  <th key={label} className="px-3 py-3 text-start font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {run.analysis.scores.map((baseline) => {
                const hypothetical = scenario.data?.scores.find((s) => s.token === baseline.token)?.score;
                const delta =
                  baseline.score !== null && hypothetical != null ? hypothetical - baseline.score : null;
                return (
                  <tr key={baseline.token}>
                    <th className="px-3 py-3 text-start font-semibold">{baseline.token}</th>
                    <td className="px-3 py-3 tabular-nums">
                      {baseline.score?.toFixed(2) ?? t('selectionReview.unavailable')}
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      {hypothetical?.toFixed(2) ?? (scenario.data ? t('selectionReview.unavailable') : '—')}
                    </td>
                    <td className="px-3 py-3 font-medium tabular-nums">
                      {delta === null ? '—' : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!scenario.data && <p className="text-xs text-ink-muted">{t('selectionReview.scenarioPending')}</p>}
      </CardBody>
    </Card>
  );
}
