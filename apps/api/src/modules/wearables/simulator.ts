import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { REFERENCE_DIR } from '@khel/db';
import { addDays, isoDate, wearableBatch, type WearableReading } from '@khel/core';

export async function simulatedBatch(date: string, stage: 'baseline' | 'correction') {
  const fixture = JSON.parse(await readFile(join(REFERENCE_DIR, '../demo/wearables.json'), 'utf8')) as {
    restingHr: number[];
    sleepMinutes: (number | null)[];
    steps: number[];
    lateSleep: number;
    correctedSleep: number;
  };
  const offset = (n: number) => isoDate(addDays(new Date(date + 'T00:00:00Z'), n));
  const readings: WearableReading[] = [];
  for (const metric of ['restingHr', 'sleepMinutes', 'steps'] as const) {
    const values = fixture[metric];
    values.forEach((value, i) => {
      if (value !== null) readings.push({ date: offset(i - values.length + 1), metric, value, revision: 1 });
    });
  }
  if (stage === 'correction')
    readings.push(
      { date: offset(-1), metric: 'sleepMinutes', value: fixture.lateSleep, revision: 1 },
      { date, metric: 'sleepMinutes', value: fixture.correctedSleep, revision: 2 },
    );
  return wearableBatch.parse({ readings }).readings;
}
