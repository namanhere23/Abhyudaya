import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { selectionRubric, type ReviewSetup, type SelectionRubric } from '@khel/core';
import { Button } from '../../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../../components/ui/Card';
import { Field, Input, Select, Textarea } from '../../../components/ui/fields';
import { ErrorState } from '../../../components/ui/states';

export function RubricEditor({
  setup,
  busy,
  error,
  onApprove,
}: {
  setup: ReviewSetup;
  busy: boolean;
  error: Error | null;
  onApprove: (rubric: SelectionRubric, reason: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState(!setup.rubric);
  const [criteria, setCriteria] = useState<SelectionRubric['criteria']>(setup.rubric?.criteria ?? []);
  const [chosen, setChosen] = useState('');
  const [from, setFrom] = useState(setup.rubric?.validFrom ?? setup.suggestedFrom);
  const [asOf, setAsOf] = useState(setup.rubric?.asOf ?? setup.asOf);
  const [reason, setReason] = useState('');
  const [attempted, setAttempted] = useState(false);
  const draft = {
    version: (setup.rubric?.version ?? 0) + 1,
    formula: 'weighted_percentile_v1' as const,
    asOf,
    validFrom: from,
    criteria,
  };
  const parsed = selectionRubric.safeParse(draft);
  const total = criteria.reduce((sum, c) => sum + c.weight, 0) * 100;
  const editable = setup.canManage && setup.open && setup.enabled;
  const patch = (index: number, values: Partial<SelectionRubric['criteria'][number]>) =>
    setCriteria((old) => old.map((c, i) => (i === index ? { ...c, ...values } : c)));
  const add = () => {
    const c = setup.catalog[Number(chosen)];
    if (!c || criteria.some((x) => x.key === c.key)) return;
    const next = [
      ...criteria,
      { key: c.key, label: c.label, basis: c.basis, weight: 0, minWeight: 0, maxWeight: 1, minimum: null },
    ];
    setCriteria(next.map((x) => ({ ...x, weight: 1 / next.length })));
    setChosen('');
  };
  return (
    <Card>
      <CardHeader title={t('selectionReview.rubric')} description={t('selectionReview.rubricIntro')} />
      <CardBody className="flex flex-col gap-4">
        {setup.rubric && (
          <p className="text-sm font-semibold text-action">
            {t('selectionReview.approved', { version: setup.rubric.version })}
          </p>
        )}
        {!editing || !editable ? (
          <>
            {setup.rubric ? (
              <ul className="divide-y divide-line text-sm">
                {setup.rubric.criteria.map((c) => (
                  <li key={c.key} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>
                      {setup.catalog.find((x) => x.key === c.key && x.basis === c.basis)?.[
                        i18n.language.startsWith('hi') ? 'labelHi' : 'label'
                      ] || c.label}
                    </span>
                    <strong className="tabular-nums">{(c.weight * 100).toFixed(1)}%</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{t('selectionReview.waitingRubric')}</p>
            )}
            {editable && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                {t('selectionReview.editRubric')}
              </Button>
            )}
          </>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setAttempted(true);
              if (parsed.success && reason.trim().length >= 5) onApprove(parsed.data, reason.trim());
            }}
          >
            {!setup.catalog.length && (
              <p className="text-sm text-ink-muted">{t('selectionReview.noCatalog')}</p>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <Field label={t('selectionReview.chooseCriterion')} className="min-w-0 flex-1">
                {({ id }) => (
                  <Select id={id} value={chosen} onChange={(e) => setChosen(e.target.value)}>
                    <option value="">{t('selectionReview.choose')}</option>
                    {setup.catalog.map((c, i) => (
                      <option
                        key={`${c.key}-${c.basis}`}
                        value={i}
                        disabled={criteria.some((x) => x.key === c.key)}
                      >
                        {(i18n.language.startsWith('hi') && c.labelHi) || c.label} · {c.basis}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Button variant="secondary" disabled={chosen === '' || busy} onClick={add}>
                {t('selectionReview.add')}
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('selectionReview.from')}>
                {({ id }) => (
                  <Input
                    id={id}
                    type="date"
                    required
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                )}
              </Field>
              <Field label={t('selectionReview.asOf')}>
                {({ id }) => (
                  <Input
                    id={id}
                    type="date"
                    required
                    max={setup.asOf}
                    value={asOf}
                    onChange={(e) => setAsOf(e.target.value)}
                  />
                )}
              </Field>
            </div>
            {criteria.map((c, index) => (
              <fieldset key={c.key} className="rounded-md border border-line p-3">
                <legend className="px-1 text-sm font-semibold">{c.label}</legend>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {(['weight', 'minWeight', 'maxWeight'] as const).map((field) => (
                    <Field key={field} label={t(`selectionReview.${field}`)}>
                      {({ id }) => (
                        <Input
                          id={id}
                          type="number"
                          required
                          min={0}
                          max={100}
                          step="any"
                          value={Number.isFinite(c[field]) ? Number((c[field] * 100).toFixed(8)) : ''}
                          onChange={(e) => patch(index, { [field]: e.target.valueAsNumber / 100 })}
                        />
                      )}
                    </Field>
                  ))}
                  <Field label={t('selectionReview.minimum')}>
                    {({ id }) => (
                      <Input
                        id={id}
                        type="number"
                        min={0}
                        max={100}
                        step="any"
                        value={c.minimum ?? ''}
                        onChange={(e) =>
                          patch(index, { minimum: e.target.value === '' ? null : e.target.valueAsNumber })
                        }
                      />
                    )}
                  </Field>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-2"
                  onClick={() => setCriteria((old) => old.filter((_, i) => i !== index))}
                >
                  {t('selectionReview.remove', { label: c.label })}
                </Button>
              </fieldset>
            ))}
            <p className="text-sm font-semibold tabular-nums">
              {t('selectionReview.weightTotal', { value: Number.isFinite(total) ? total.toFixed(2) : '—' })}
            </p>
            <Field label={t('selectionReview.approvalReason')} required>
              {({ id }) => (
                <Textarea
                  id={id}
                  minLength={5}
                  maxLength={1000}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              )}
            </Field>
            {attempted && !parsed.success && (
              <p role="alert" className="text-sm text-danger">
                {t('selectionReview.rubricInvalid')}
              </p>
            )}
            {error && <ErrorState error={error} />}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={busy} disabled={!criteria.length || reason.trim().length < 5}>
                {t('selectionReview.approve')}
              </Button>
              {setup.rubric && (
                <Button variant="ghost" onClick={() => setEditing(false)}>
                  {t('selectionReview.cancel')}
                </Button>
              )}
            </div>
          </form>
        )}
      </CardBody>
    </Card>
  );
}
