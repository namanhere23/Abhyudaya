import type { TFunction } from 'i18next';
import type { DrillCondition } from '@khel/core/video/drill-rule';

export function describeCheck(t: TFunction, condition: DrillCondition, actual?: number) {
  const point = (name: string) =>
    name
      .split('.')
      .map((part) => t('drills.point.' + part))
      .join(' ');
  const angle = condition.measure === 'angle';
  const unit = angle ? '°' : '%';
  const movement = angle
    ? t('teach.angle', { joint: point(condition.b) })
    : t('teach.' + condition.measure, { a: point(condition.a), b: point(condition.b) });
  const target = t('drills.comparison.' + condition.compare) + ' ' + condition.value + unit;
  return actual === undefined
    ? movement + ' · ' + target
    : t('teach.measured', { movement, actual: Math.round(actual) + unit, target });
}
