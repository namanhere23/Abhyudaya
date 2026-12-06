import { parseHumanId, parseQrPayload } from '@khel/core';
import { athleteByHumanId } from '../offline/repos';
import type { OfflineStore } from '../offline/store';

export type ScanResult =
  | { kind: 'found'; athleteId: string; humanId: string }
  | { kind: 'notOnPhone'; humanId: string }
  | { kind: 'invalid' };

/**
 * Resolves a scanned ID card, or a State Athlete ID typed in, against the athletes on this phone. Works
 * offline: the card's signature is checked by the server (`/athletes/by-qr`), but a coach in the field only
 * needs to know which of their own athletes is standing in front of them.
 */
export async function resolveScan(store: OfflineStore, text: string): Promise<ScanResult> {
  const humanId = parseQrPayload(text)?.humanId ?? text.trim().toUpperCase();
  if (parseHumanId(humanId)?.kind !== 'athlete') return { kind: 'invalid' };
  const athlete = await athleteByHumanId(store, humanId);
  return athlete ? { kind: 'found', athleteId: athlete.id, humanId } : { kind: 'notOnPhone', humanId };
}
