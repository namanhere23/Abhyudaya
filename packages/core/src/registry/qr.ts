import { isValidHumanId } from '../ids/human-id';

/**
 * ID-card QR payload (PRD FR-REG-02): `KP1:<humanId>:<sig>`. The signature is an HMAC made on the server
 * (see the API's `qr` module); a device offline resolves the ID from its local store and the server checks
 * the signature when online.
 */
export const QR_VERSION = 'KP1';

/** The bytes the server signs for a card. */
export const qrSigningInput = (humanId: string): string => `khel-qr\u0000${humanId}`;

export const formatQrPayload = (humanId: string, sig: string): string => `${QR_VERSION}:${humanId}:${sig}`;

export interface ParsedQr {
  humanId: string;
  sig: string;
}

/** Parses a scanned payload; null when it is not a Khel Pragati card or the ID's check digit is wrong. */
export function parseQrPayload(text: string): ParsedQr | null {
  const m = /^KP1:([A-Z]{3}-[0-9-]+):([A-Za-z0-9_-]{8,64})$/.exec(text.trim());
  if (!m || !isValidHumanId(m[1]!)) return null;
  return { humanId: m[1]!, sig: m[2]! };
}
