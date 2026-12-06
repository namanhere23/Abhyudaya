import { ApiClient, type StoredTokens, type TokenStore } from '@khel/api-client';
import { i18n } from './i18n';

const KEY = 'kp.session';

/**
 * Web token storage. Tokens live in localStorage so a reload keeps the session; access tokens are
 * short-lived and refresh tokens rotate (PRD §20.1). Moving to httpOnly cookies is tracked as a
 * hardening item (P20).
 */
export class LocalTokenStore implements TokenStore {
  get(): StoredTokens | null {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as StoredTokens) : null;
    } catch {
      return null;
    }
  }
  set(tokens: StoredTokens | null): void {
    if (tokens) localStorage.setItem(KEY, JSON.stringify(tokens));
    else localStorage.removeItem(KEY);
  }
}

export const API_BASE = import.meta.env.VITE_API_URL ?? '';

export function createApiClient(
  onSessionExpired: () => void,
  store: TokenStore = new LocalTokenStore(),
): ApiClient {
  return new ApiClient({
    baseUrl: API_BASE || window.location.origin,
    store,
    onSessionExpired,
    language: () => (i18n.language === 'hi' ? 'hi' : 'en'),
  });
}
