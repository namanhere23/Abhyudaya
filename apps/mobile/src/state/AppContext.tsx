import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import { ApiClient, ApiError, NetworkError } from '@khel/api-client';
import type { SyncReferencePack, TokenResponse } from '@khel/core';
import type { Lang } from '@khel/i18n';
import { openExpoSqlite } from '../offline/expo-driver';
import { OfflineStore } from '../offline/store';
import { SyncEngine, type SyncStatus } from '../sync/engine';
import { publishQueuedSets } from '../screens/video/live-publication';
import { SyncScheduler } from '../sync/scheduler';
import { signPush } from '../sync/signing';
import { deviceLanguage, i18n } from '../lib/i18n';
import { attemptUnlock, hashPin, shouldLock, type UnlockResult } from '../lib/pin';
import { prefs as prefsStore, secure, secureTokens, type DeviceSession, type Prefs } from '../lib/secure';

export type Phase = 'loading' | 'signedOut' | 'needsPin' | 'locked' | 'ready';

/** API origin; the client appends /api/v1. Set EXPO_PUBLIC_API_URL for a device on the network. */
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000';
/** Used only until the first reference pack arrives (it carries `auth.pin_max_attempts`). */
const FALLBACK_PIN_ATTEMPTS = 3;

interface AppValue {
  phase: Phase;
  session: DeviceSession | null;
  client: ApiClient;
  store: OfflineStore | null;
  status: SyncStatus | null;
  reference: SyncReferencePack | null;
  online: boolean;
  nextSyncAt: number | null;
  prefs: Prefs;
  setPrefs: (p: Partial<Prefs>) => Promise<void>;
  setting: <T>(key: string) => T | undefined;
  signedIn: (t: TokenResponse) => Promise<void>;
  createPin: (pin: string) => Promise<void>;
  unlock: (pin: string) => Promise<UnlockResult>;
  /** Back to the SMS sign-in, keeping data on the phone (forgot PIN, locked out, session ended). */
  signInAgain: () => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<boolean>;
  /** After a local write: refresh counts and try to send soon. */
  afterWrite: () => void;
}

const AppContext = createContext<AppValue | null>(null);

export function useApp(): AppValue {
  const v = useContext(AppContext);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [session, setSession] = useState<DeviceSession | null>(null);
  const [store, setStore] = useState<OfflineStore | null>(null);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [reference, setReference] = useState<SyncReferencePack | null>(null);
  const [online, setOnline] = useState(true);
  const [nextSyncAt, setNextSyncAt] = useState<number | null>(null);
  const [prefs, setPrefsState] = useState<Prefs>({ language: deviceLanguage(), outdoor: false });
  const engineRef = useRef<SyncEngine | null>(null);
  const schedulerRef = useRef<SyncScheduler | null>(null);
  const backgroundedAt = useRef<number | null>(null);
  const referenceRef = useRef<SyncReferencePack | null>(null);
  referenceRef.current = reference;

  const client = useMemo(
    () =>
      new ApiClient({
        baseUrl: API_URL,
        store: secureTokens,
        language: () => i18n.language as Lang,
        onSessionExpired: () => {
          // Keep the phone's data: the coach signs in again and unsent work is still there.
          setPhase((p) => (p === 'ready' || p === 'locked' ? 'signedOut' : p));
        },
      }),
    [],
  );

  const setting = useCallback(<T,>(key: string) => referenceRef.current?.settings[key] as T | undefined, []);

  /* ------------------------------- boot ------------------------------- */
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const p = { language: deviceLanguage(), outdoor: false, ...(await prefsStore.get()) } as Prefs;
      await i18n.changeLanguage(p.language);
      const db = new OfflineStore(await openExpoSqlite());
      await db.init();
      const ref = await db.getMeta('reference');
      const s = await secure.session();
      const tokens = await secureTokens.get();
      if (cancelled) return;
      setPrefsState(p);
      setStore(db);
      if (ref) setReference(JSON.parse(ref) as SyncReferencePack);
      setSession(s);
      if (!s || !tokens) setPhase('signedOut');
      else setPhase((await secure.pin()) ? 'locked' : 'needsPin');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------------------------- reference pack ---------------------------- */
  const refreshReference = useCallback(async () => {
    if (!store) return;
    const res = await client.sync.reference(await store.getMeta('reference_etag'));
    if (res.notModified) return;
    await store.setMeta('reference', JSON.stringify(res.data));
    await store.setMeta('reference_etag', res.etag);
    setReference(res.data);
  }, [client, store]);

  /* ----------------------------- sync engine ----------------------------- */
  useEffect(() => {
    if (phase !== 'ready' || !store || !session) return;
    const engine = new SyncEngine(
      store,
      {
        push: (batch) =>
          client.sync.push(batch, session.deviceSecret ? (body) => signPush(session.deviceSecret!, body) : undefined),
        pull: (cursor) => client.sync.pull(cursor),
      },
      {
        batchSize: () => Number(setting('sync.push_batch_max') ?? 50),
        isOffline: (e) => e instanceof NetworkError,
        isSignedOut: (e) => e instanceof ApiError && e.status === 401,
      },
    );
    const scheduler = new SyncScheduler(
      {
        sync: async () => {
          await publishQueuedSets(store, session.userId, client.video.publishLive);
          const report = await engine.sync();
          if (Platform.OS === 'android' && session.role === 'athlete') {
            await import('../sync/wearable-outbox')
              .then(({ flushTracker }) => flushTracker(store, session, client))
              .catch(() => undefined);
          }
          await refreshReference().catch(() => undefined);
          return report;
        },
      },
      {
        intervalMs: () => Number(setting('sync.interval_minutes') ?? 15) * 60_000,
        retryMaxMs: () => Number(setting('sync.retry_max_minutes') ?? 30) * 60_000,
      },
    );
    engineRef.current = engine;
    schedulerRef.current = scheduler;
    const off = engine.subscribe((s) => {
      setStatus(s);
      setNextSyncAt(scheduler.nextAt);
    });
    void engine.refresh();
    void scheduler.trigger('start').then(() => setNextSyncAt(scheduler.nextAt));
    return () => {
      off();
      scheduler.stop();
      engineRef.current = null;
      schedulerRef.current = null;
    };
  }, [phase, store, session, client, setting, refreshReference]);

  /* ------------------------- network and app state ------------------------- */
  useEffect(() => {
    let wasOnline = true;
    const off = NetInfo.addEventListener((s) => {
      const now = s.isConnected !== false && s.isInternetReachable !== false;
      setOnline(now);
      if (now && !wasOnline) void schedulerRef.current?.trigger('reconnect');
      wasOnline = now;
    });
    return off;
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        backgroundedAt.current ??= Date.now();
        return;
      }
      if (state !== 'active') return;
      const lockMinutes = Number(setting('auth.app_lock_minutes') ?? 15);
      if (shouldLock(backgroundedAt.current, Date.now(), lockMinutes)) setPhase((p) => (p === 'ready' ? 'locked' : p));
      backgroundedAt.current = null;
      void schedulerRef.current?.trigger('foreground');
    });
    return () => sub.remove();
  }, [setting]);

  /* --------------------------------- auth --------------------------------- */
  const signedIn = useCallback(
    async (t: TokenResponse) => {
      const me = await client.auth.me();
      const previous = await secure.session();
      // A different person on this phone never sees the last user's data.
      if (store && previous && previous.userId !== t.user.id) await store.wipe();
      const next: DeviceSession = {
        deviceId: t.deviceId,
        deviceSecret: t.deviceSecret ?? previous?.deviceSecret ?? null,
        userId: t.user.id,
        name: t.user.displayName,
        nameHi: t.user.displayNameHi,
        role: t.position.role,
        capabilities: me.capabilities,
      };
      await secure.setSession(next);
      await secure.setPinFailures(0);
      setSession(next);
      await refreshReference().catch(() => undefined);
      setPhase((await secure.pin()) && previous?.userId === t.user.id ? 'ready' : 'needsPin');
    },
    [client, store, refreshReference],
  );

  const createPin = useCallback(
    async (pin: string) => {
      await secure.setPin(hashPin(pin, Crypto.getRandomBytes(16)));
      await secure.setPinFailures(0);
      // Also register it with the server for this device (used for re-confirming sensitive actions).
      if (session?.deviceId) await client.auth.setPin(pin).catch(() => undefined);
      setPhase('ready');
    },
    [client, session],
  );

  const signInAgain = useCallback(async () => {
    schedulerRef.current?.stop();
    await secureTokens.set(null);
    await secure.setPin(null);
    setPhase('signedOut');
  }, []);

  const unlock = useCallback(
    async (pin: string): Promise<UnlockResult> => {
      const rec = await secure.pin();
      if (!rec) {
        setPhase('needsPin');
        return { ok: true };
      }
      const max = Number(setting('auth.pin_max_attempts') ?? FALLBACK_PIN_ATTEMPTS);
      const { result, failures } = attemptUnlock(pin, rec, await secure.pinFailures(), max);
      await secure.setPinFailures(failures);
      if (result.ok) setPhase('ready');
      else if (result.lockedOut) await signInAgain();
      return result;
    },
    [setting, signInAgain],
  );

  const signOut = useCallback(async () => {
    schedulerRef.current?.stop();
    await client.auth.logout().catch(() => undefined);
    await store?.wipe();
    await secure.clearAccount();
    setSession(null);
    setReference(null);
    setStatus(null);
    setPhase('signedOut');
  }, [client, store]);

  const setPrefs = useCallback(
    async (p: Partial<Prefs>) => {
      const next = { ...prefs, ...p };
      setPrefsState(next);
      await prefsStore.set(next);
      if (p.language) await i18n.changeLanguage(p.language);
    },
    [prefs],
  );

  const syncNow = useCallback(async () => (await schedulerRef.current?.trigger('manual')) ?? false, []);
  const afterWrite = useCallback(() => {
    void engineRef.current?.refresh();
    void schedulerRef.current?.trigger('write');
  }, []);

  const value: AppValue = {
    phase,
    session,
    client,
    store,
    status,
    reference,
    online,
    nextSyncAt,
    prefs,
    setPrefs,
    setting,
    signedIn,
    createPin,
    unlock,
    signInAgain,
    signOut,
    syncNow,
    afterWrite,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/** Re-runs a store query whenever the offline store changes. */
export function useLive<T>(query: (store: OfflineStore) => Promise<T>, deps: unknown[]): T | undefined {
  const { store } = useApp();
  const [value, setValue] = useState<T>();
  useEffect(() => {
    if (!store) return;
    let alive = true;
    const run = () => void query(store).then((v) => alive && setValue(v));
    run();
    const off = store.subscribe(run);
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `query` is recreated each render; deps decide
  }, [store, ...deps]);
  return value;
}

export const platformName = (): 'android' | 'ios' | 'web' =>
  Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
