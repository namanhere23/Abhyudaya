import { kv } from './kv';
import type { StoredTokens, TokenStore } from '@khel/api-client';
import type { PinRecord } from './pin';

/** What the phone keeps about the signed-in user, in the platform keystore (Keychain / Keystore). */
export interface DeviceSession {
  deviceId: string | null;
  deviceSecret: string | null;
  userId: string;
  name: string;
  nameHi: string | null;
  role: string;
  capabilities: Record<string, string>;
}

const KEYS = {
  tokens: 'kp.tokens',
  session: 'kp.session',
  pin: 'kp.pin',
  pinFailures: 'kp.pin_failures',
  prefs: 'kp.prefs',
} as const;

async function read<T>(key: string): Promise<T | null> {
  const raw = await kv.get(key);
  return raw ? (JSON.parse(raw) as T) : null;
}
async function write(key: string, value: unknown): Promise<void> {
  if (value === null || value === undefined) await kv.remove(key);
  else await kv.set(key, JSON.stringify(value));
}

export const secureTokens: TokenStore = {
  get: () => read<StoredTokens>(KEYS.tokens),
  set: (t) => write(KEYS.tokens, t),
};

export const secure = {
  session: () => read<DeviceSession>(KEYS.session),
  setSession: (s: DeviceSession | null) => write(KEYS.session, s),
  pin: () => read<PinRecord>(KEYS.pin),
  setPin: (p: PinRecord | null) => write(KEYS.pin, p),
  pinFailures: async () => (await read<number>(KEYS.pinFailures)) ?? 0,
  setPinFailures: (n: number) => write(KEYS.pinFailures, n),
  /** Everything except preferences (language, outdoor mode survive sign-out). */
  async clearAccount() {
    for (const k of [KEYS.tokens, KEYS.session, KEYS.pin, KEYS.pinFailures]) await kv.remove(k);
  },
};

export interface Prefs {
  language: 'en' | 'hi';
  outdoor: boolean;
}
export const prefs = {
  get: () => read<Partial<Prefs>>(KEYS.prefs),
  set: (p: Prefs) => write(KEYS.prefs, p),
};
