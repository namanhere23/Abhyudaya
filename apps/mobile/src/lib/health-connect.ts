import type { WearableReading, WearableMetric } from '@khel/core';
import { istToday } from '@khel/core';
export async function readAndroidDays(metrics: WearableMetric[]) {
  const hc = await import('react-native-health-connect');
  if (!(await hc.initialize())) throw new Error('Health Connect unavailable');
  const supported = { restingHr: 'RestingHeartRate', steps: 'Steps', sleepMinutes: 'SleepSession' } as const;
  const types = metrics.map((m) => {
    if (m !== 'restingHr' && m !== 'steps' && m !== 'sleepMinutes') throw new Error('Unsupported type');
    return supported[m];
  });
  const granted = await hc.requestPermission(types.map((recordType) => ({ recordType, accessType: 'read' })));
  if (!types.every((t) => granted.some((p) => p.recordType === t && p.accessType === 'read')))
    throw new Error('Missing Health Connect permission');
  const capturedAt = new Date(),
    through = istToday(capturedAt);
  const start = new Date(through + 'T00:00:00'),
    end = new Date(start);
  start.setDate(start.getDate() - 27);
  end.setDate(end.getDate() + 1);
  const from = [
    start.getFullYear(),
    String(start.getMonth() + 1).padStart(2, '0'),
    String(start.getDate()).padStart(2, '0'),
  ].join('-');
  const request = {
    timeRangeFilter: {
      operator: 'between' as const,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
    },
    timeRangeSlicer: { period: 'DAYS' as const, length: 1 },
  };
  const readings: WearableReading[] = [];
  for (const recordType of types) {
    if (recordType === 'Steps') {
      const rows = await hc.aggregateGroupByPeriod({ ...request, recordType: 'Steps' });
      for (const row of rows)
        if (row.result.dataOrigins.length)
          readings.push({
            date: row.startTime.slice(0, 10),
            metric: 'steps',
            value: row.result.COUNT_TOTAL,
            revision: 1,
          });
    } else if (recordType === 'SleepSession') {
      const rows = await hc.aggregateGroupByPeriod({ ...request, recordType: 'SleepSession' });
      for (const row of rows)
        if (row.result.dataOrigins.length)
          readings.push({
            date: row.startTime.slice(0, 10),
            metric: 'sleepMinutes',
            value: row.result.SLEEP_DURATION_TOTAL / 60,
            revision: 1,
          });
    } else {
      const rows = await hc.aggregateGroupByPeriod({ ...request, recordType: 'RestingHeartRate' });
      for (const row of rows)
        if (row.result.dataOrigins.length)
          readings.push({
            date: row.startTime.slice(0, 10),
            metric: 'restingHr',
            value: row.result.BPM_AVG,
            revision: 1,
          });
    }
  }
  return { from, through, capturedAt: capturedAt.toISOString(), readings };
}
