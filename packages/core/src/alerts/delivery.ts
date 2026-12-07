import { istHour } from '../time';

/** Quiet hours in IST, as whole hours: start 21, end 7 means 21:00 until 07:00 the next morning. */
export interface QuietHours {
  startHour: number;
  endHour: number;
}

const IST_OFFSET_MS = 330 * 60_000;

export function inQuietHours(at: Date, q: QuietHours): boolean {
  const h = istHour(at);
  return q.startHour > q.endHour ? h >= q.startHour || h < q.endHour : h >= q.startHour && h < q.endHour;
}

/**
 * When an SMS or WhatsApp message may go out (FR-ALR-06): now, or the end of quiet hours in IST.
 * In-app and push are not held; this is for the channels that wake people up.
 */
export function releaseAt(now: Date, q: QuietHours): Date {
  if (!inQuietHours(now, q)) return now;
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const release = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), q.endHour));
  if (ist.getUTCHours() >= q.endHour) release.setUTCDate(release.getUTCDate() + 1);
  return new Date(release.getTime() - IST_OFFSET_MS);
}
