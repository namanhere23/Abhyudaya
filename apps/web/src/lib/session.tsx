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
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiClient } from '@khel/api-client';
import type { MeResponse } from '@khel/core';
import { createApiClient } from './api';
import { IDLE_SIGNED_OUT_KEY, startIdleTimer } from './idle';

export type SessionStatus = 'loading' | 'anonymous' | 'ready';

export interface SessionValue {
  client: ApiClient;
  status: SessionStatus;
  me: MeResponse | null;
  /** Rule the active position holds for a capability (own, inst, dist, …), or undefined. */
  can(capability: string): string | undefined;
  /** Call after any sign-in so the session and every query reload. */
  signedIn(): Promise<void>;
  signOut(): Promise<void>;
  /** The refresh token was refused while the user was working: show re-authentication in place. */
  expired: boolean;
  clearExpired(): void;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children, client: injected }: { children: ReactNode; client?: ApiClient }) {
  const queryClient = useQueryClient();
  const [expired, setExpired] = useState(false);
  const [hasTokens, setHasTokens] = useState<boolean | null>(null);
  const hadSession = useRef(false);

  const client = useMemo(
    () =>
      injected ??
      createApiClient(() => {
        // Keep the current page (and any unsaved input) mounted; ask for sign-in on top of it.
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
    queryFn: () => client.auth.me(),
    enabled: tokensPresent === true,
    retry: false,
    staleTime: 60_000,
  });
  if (meQuery.data) hadSession.current = true;

  let status: SessionStatus = 'loading';
  if (tokensPresent === false) status = 'anonymous';
  else if (meQuery.data) status = 'ready';
  else if (meQuery.isError && !expired) status = 'anonymous';

  const signedIn = useCallback(async () => {
    setHasTokens(true);
    setExpired(false);
    await queryClient.invalidateQueries();
  }, [queryClient]);

  const signOut = useCallback(async () => {
    await client.auth.logout().catch(() => undefined);
    hadSession.current = false;
    setHasTokens(false);
    queryClient.clear();
  }, [client, queryClient]);

  // Sign out after the configured time without activity in any tab (PRD §12, auth.web_idle_minutes).
  const idleMinutes = meQuery.data?.session?.idleMinutes;
  useEffect(() => {
    if (!idleMinutes) return;
    return startIdleTimer(idleMinutes, () => {
      try {
        sessionStorage.setItem(IDLE_SIGNED_OUT_KEY, String(idleMinutes));
      } catch {
        // The notice on the sign-in page is optional.
      }
      void signOut();
    });
  }, [idleMinutes, signOut]);

  const value = useMemo<SessionValue>(
    () => ({
      client,
      status,
      me: meQuery.data ?? null,
      can: (capability) => meQuery.data?.capabilities[capability],
      signedIn,
      signOut,
      expired,
      clearExpired: () => setExpired(false),
    }),
    [client, status, meQuery.data, signedIn, signOut, expired],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>');
  return ctx;
}
