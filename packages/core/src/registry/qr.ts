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

/** The route contains only the signed permanent ID. The website resolves it after sign-in. */
export const journeyPath = (payload: string): string => '/journey/' + encodeURIComponent(payload);

/** Printed links enter at the root so static hosting can serve the app without a rewrite. */
export const journeyPathFromHash = (hash: string): string | undefined =>
  /^#(\/journey\/[A-Za-z0-9_%:-]+)$/.exec(hash)?.[1];

/** Parses a scanned payload; null when it is not an Abhyudaya card or the ID's check digit is wrong. */
export function parseQrPayload(text: string): ParsedQr | null {
  let payload = text.trim();
  if (/^https?:\/\//i.test(payload)) {
    try {
      const url = new URL(payload);
      const path = url.pathname === '/' ? journeyPathFromHash(url.hash) : url.pathname;
      const route = /^\/journey\/([^/]+)$/.exec(path ?? '');
      if (!route || url.username || url.password) return null;
      payload = decodeURIComponent(route[1]!);
    } catch {
      return null;
    }
  }
  const m = /^KP1:([A-Z]{3}-[0-9-]+):([A-Za-z0-9_-]{8,64})$/.exec(payload);
  if (!m || !isValidHumanId(m[1]!)) return null;
  return { humanId: m[1]!, sig: m[2]! };
}
