import { useTranslation } from 'react-i18next';
import {
  drillParts,
  drillComparison,
  drillMeasure,
  type DrillPose,
  type DrillRule,
  type DrillCondition,
} from '@khel/core/video/drill-rule';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/fields';

const points = ['nose', ...drillParts, ...drillParts.flatMap((p) => ['left.' + p, 'right.' + p])];
export function RuleEditor({ rule, onChange }: { rule: DrillRule; onChange: (rule: DrillRule) => void }) {
  const { t } = useTranslation();
  const pointName = (point: string) =>
    point
      .split('.')
      .map((s) => t('drills.point.' + s))
      .join(' ');
  function editPose(pose: DrillPose, update: (pose: DrillPose) => void) {
    const condition = (i: number, c: DrillCondition) =>
      update({ ...pose, conditions: pose.conditions.map((p, j) => (j === i ? c : p)) });
    return (
      <div className="grid gap-2">
        {pose.conditions.length > 1 && (
          <Select
            aria-label={t('drills.combine')}
            value={pose.match}
            onChange={(e) => update({ ...pose, match: e.target.value as DrillPose['match'] })}
          >
            <option value="all">{t('drills.all')}</option>
            <option value="any">{t('drills.any')}</option>
          </Select>
        )}
        {pose.conditions.map((c, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            <Select
              aria-label={t('drills.measure')}
              value={c.measure}
              onChange={(e) =>
                condition(i, {
                  ...c,
                  measure: e.target.value as DrillCondition['measure'],
                  c: e.target.value === 'angle' ? (c.c ?? 'wrist') : undefined,
                })
              }
            >
              {drillMeasure.options.map((m) => (
                <option key={m} value={m}>
                  {t('drills.metrics.' + m)}
                </option>
              ))}
            </Select>
            {(['a', 'b', ...(c.measure === 'angle' ? ['c'] : [])] as ('a' | 'b' | 'c')[]).map((key) => (
              <Select
                key={key}
                aria-label={t('drills.landmark', { point: key.toUpperCase() })}
                value={c[key] ?? ''}
                onChange={(e) => condition(i, { ...c, [key]: e.target.value })}
              >
                {points.map((p) => (
                  <option value={p} key={p}>
                    {pointName(p)}
                  </option>
                ))}
              </Select>
            ))}
            <Select
              aria-label={t('drills.compare')}
              value={c.compare}
              onChange={(e) => condition(i, { ...c, compare: e.target.value as DrillCondition['compare'] })}
            >
              {drillComparison.options.map((s) => (
                <option key={s} value={s}>
                  {t('drills.comparison.' + s)}
                </option>
              ))}
            </Select>
            <Input
              aria-label={t('drills.value')}
              type="number"
              step="any"
              value={c.value}
              onChange={(e) => condition(i, { ...c, value: Number(e.target.value) })}
            />
            {pose.conditions.length > 1 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => update({ ...pose, conditions: pose.conditions.filter((_, j) => i !== j) })}
              >
                {t('drills.remove')}
              </Button>
            )}
          </div>
        ))}
        {pose.conditions.length < 8 && (
          <button
            type="button"
            className="justify-self-start text-sm text-action underline"
            onClick={() => update({ ...pose, conditions: [...pose.conditions, { ...pose.conditions[0]! }] })}
          >
            {t('drills.addCheck')}
          </button>
        )}
      </div>
    );
  }
  const stage = (i: number, change: Partial<DrillRule['steps'][number]>) =>
    onChange({ ...rule, steps: rule.steps.map((step, j) => (i === j ? { ...step, ...change } : step)) });
  return (
    <div className="grid gap-4">
      <Select
        aria-label={t('drills.kind')}
        value={rule.mode}
        onChange={(e) =>
          onChange({
            ...rule,
            mode: e.target.value as DrillRule['mode'],
            steps: e.target.value === 'hold' ? rule.steps.slice(0, 1) : rule.steps,
          })
        }
      >
        <option value="cycle">{t('drills.cycle')}</option>
        <option value="hold">{t('drills.static')}</option>
      </Select>
      <p className="text-sm text-ink-muted">{t('drills.units')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          {t('drills.goalReps')}
          <Input
            type="number"
            min={1}
            max={5000}
            value={rule.goal?.repetitions ?? ''}
            onChange={(e) =>
              onChange({
                ...rule,
                goal: e.target.value ? { ...rule.goal, repetitions: Number(e.target.value) } : undefined,
              })
            }
          />
        </label>
        {rule.goal && (
          <label className="grid gap-1 text-sm">
            {t('drills.goalSeconds')}
            <Input
              type="number"
              min={0.001}
              max={120}
              step="any"
              value={rule.goal.withinMs === undefined ? '' : rule.goal.withinMs / 1000}
              onChange={(e) =>
                onChange({
                  ...rule,
                  goal: {
                    ...rule.goal!,
                    withinMs: e.target.value ? Math.round(Number(e.target.value) * 1000) : undefined,
                  },
                })
              }
            />
          </label>
        )}
      </div>
      {rule.mode === 'cycle' && (
        <fieldset className="grid gap-2">
          <legend className="font-semibold">{t('drills.ready')}</legend>
          {editPose(rule.ready, (ready) => onChange({ ...rule, ready }))}
        </fieldset>
      )}
      {rule.steps.map((step, i) => (
        <fieldset key={i} className="grid gap-2 border-t border-line pt-2">
          <legend className="font-semibold">{t('drills.step', { n: i + 1 })}</legend>
          {editPose(step, (next) => stage(i, next))}
          <label className="flex items-center gap-3 text-sm">
            {t('drills.seconds')}
            <Input
              className="max-w-28"
              type="number"
              min={0}
              max={120}
              step="0.01"
              value={step.holdMs / 1000}
              onChange={(e) => stage(i, { holdMs: Math.round(Number(e.target.value) * 1000) })}
            />
          </label>
          {rule.steps.length > 1 && (
            <Button
              variant="ghost"
              onClick={() => onChange({ ...rule, steps: rule.steps.filter((_, j) => i !== j) })}
            >
              {t('drills.removeStep')}
            </Button>
          )}
        </fieldset>
      ))}
      {rule.mode === 'cycle' && rule.steps.length < 8 && (
        <Button
          variant="secondary"
          onClick={() => onChange({ ...rule, steps: [...rule.steps, structuredClone(rule.steps.at(-1)!)] })}
        >
          {t('drills.addStep')}
        </Button>
      )}
    </div>
  );
}
