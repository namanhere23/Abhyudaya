import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiClient } from '@khel/api-client';
import type { MeResponse } from '@khel/core';
import { createApiClient } from './api';
import { applyAccountLanguage } from './i18n';
import { IDLE_SIGNED_OUT_KEY, startIdleTimer } from './idle';
import { offlineQueue, queueOwner } from './offline-queue';

export type SessionStatus = 'loading' | 'anonymous' | 'ready';
export interface SessionValue {
  client: ApiClient;
  status: SessionStatus;
  me: MeResponse | null;
  can(capability: string): string | undefined;
  signedIn(): Promise<void>;
  signOut(): Promise<void>;
  /** Use before changing a demo persona or any other identity while signed in. */
  changeIdentity(authenticate: () => Promise<unknown>): Promise<void>;
  switchPosition(positionId: string): Promise<void>;
  identityError: boolean;
  expired: boolean;
  clearExpired(): void;
}
const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children, client: injected }: { children: ReactNode; client?: ApiClient }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [expired, setExpired] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [identityError, setIdentityError] = useState(false);
  const [hasTokens, setHasTokens] = useState<boolean | null>(null);
  const hadSession = useRef(false);
  const lastMe = useRef<MeResponse | null>(null);
  const changing = useRef(false);
  const client = useMemo(
    () =>
      injected ??
      createApiClient(() => {
        void offlineQueue.pause();
        if (hadSession.current) setExpired(true);
      }),
    [injected],
  );
  const tokensQuery = useQuery({
    queryKey: ['session-tokens'],
    queryFn: () => client.hasSession(),
    staleTime: Infinity,
  });
  const tokensPresent = hasTokens ?? tokensQuery.data ?? null;
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: ({ signal }) => client.get<MeResponse>('/me', undefined, { signal }),
    enabled: tokensPresent === true && !transitioning,
    retry: false,
    staleTime: 60_000,
  });
  useEffect(() => {
    if (meQuery.data) {
      hadSession.current = true;
      lastMe.current = meQuery.data;
    }
  }, [meQuery.data]);

  const applySession = useCallback(
    (me: MeResponse) => {
      lastMe.current = me;
      hadSession.current = true;
      queryClient.setQueryData(['me'], me);
      queryClient.setQueryData(['session-tokens'], true);
      setHasTokens(true);
      setExpired(false);
      setIdentityError(false);
    },
    [queryClient],
  );

  const signedIn = useCallback(async () => {
    await offlineQueue.pause();
    const me = await client.auth.me();
    if (lastMe.current && queueOwner(lastMe.current) !== queueOwner(me)) {
      await queryClient.cancelQueries();
      queryClient.clear();
    }
    applySession(me);
    await queryClient.invalidateQueries();
  }, [client, queryClient, applySession]);

  const changeIdentity = useCallback(
    async (authenticate: () => Promise<unknown>) => {
      if (changing.current) return;
      changing.current = true;
      setIdentityError(false);
      setTransitioning(true);
      try {
        await offlineQueue.pause();
        await queryClient.cancelQueries();
        queryClient.clear();
        await authenticate();
        applySession(await client.auth.me());
      } catch (error) {
        // A rejected switch may leave the old session valid. Revalidate it rather than restoring stale data.
        try {
          applySession(await client.auth.me());
        } catch {
          setHasTokens(false);
          hadSession.current = false;
          lastMe.current = null;
        }
        setIdentityError(true);
        throw error;
      } finally {
        changing.current = false;
        setTransitioning(false);
      }
    },
    [client, queryClient, applySession],
  );

  const switchPosition = useCallback(
    async (positionId: string) => {
      if (lastMe.current?.position.id === positionId) return;
      await changeIdentity(() => client.auth.switchPosition(positionId));
    },
    [client, changeIdentity],
  );

  const signOut = useCallback(async () => {
    setTransitioning(true);
    await offlineQueue.pause();
    await queryClient.cancelQueries();
    await client.auth.logout().catch(() => undefined);
    hadSession.current = false;
    lastMe.current = null;
    setHasTokens(false);
    setExpired(false);
    queryClient.clear();
    setTransitioning(false);
  }, [client, queryClient]);

  const idleMinutes = meQuery.data?.session?.idleMinutes;
  useEffect(() => {
    if (!idleMinutes) return;
    return startIdleTimer(idleMinutes, () => {
      try {
        sessionStorage.setItem(IDLE_SIGNED_OUT_KEY, String(idleMinutes));
      } catch {
        /* optional notice */
      }
      void signOut();
    });
  }, [idleMinutes, signOut]);

  // Other tabs may replace credentials. Pause immediately and revalidate before showing scoped data.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key !== 'kp.session') return;
      void changeIdentity(async () => undefined).catch(() => undefined);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [changeIdentity]);

  let status: SessionStatus = 'loading';
  if (!transitioning) {
    if (tokensPresent === false) status = 'anonymous';
    else if (meQuery.data) status = 'ready';
    else if (meQuery.isError && !expired) status = 'anonymous';
  }
  const me = transitioning ? null : (meQuery.data ?? null);
  useEffect(() => {
    let active = true;
    if (me) void applyAccountLanguage(me.user.preferredLang, () => active).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [me]);
  const value = useMemo<SessionValue>(
    () => ({
      client,
      status,
      me,
      can: (capability) => me?.capabilities[capability],
      signedIn,
      signOut,
      changeIdentity,
      switchPosition,
      identityError,
      expired,
      clearExpired: () => setExpired(false),
    }),
    [client, status, me, signedIn, signOut, changeIdentity, switchPosition, identityError, expired],
  );
  return (
    <SessionContext.Provider value={value}>
      {transitioning && (
        <p role="status" className="p-4 text-sm text-ink-muted">
          {t('webRecovery.switching')}
        </p>
      )}
      {children}
    </SessionContext.Provider>
  );
}
export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
