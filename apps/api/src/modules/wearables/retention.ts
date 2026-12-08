import { lt } from 'drizzle-orm';
import { addDays, istToday, isoDate, wearableRetentionDays } from '@khel/core';
import { schema as s, type Db } from '@khel/db';
import type { ConfigService } from '../config/service';

export async function retentionCutoff(config: ConfigService, today = istToday()) {
  const days = wearableRetentionDays.parse(await config.get('wearables.retention_days'));
  return isoDate(addDays(new Date(today), 1 - days));
}
export class WearableRetention {
  private completed = '';
  constructor(
    private db: Db,
    private config: ConfigService,
  ) {}
  async run(now: Date) {
    const today = istToday(now);
    if (this.completed === today) return;
    const cutoff = await retentionCutoff(this.config, today);
    await this.db.delete(s.wearableReadings).where(lt(s.wearableReadings.date, cutoff));
    this.completed = today;
  }
}
