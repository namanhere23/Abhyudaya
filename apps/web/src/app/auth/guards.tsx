import type { ReactNode } from 'react';
import { journeyPathFromHash } from '@khel/core';
import { Navigate, useLocation } from 'react-router';
import { useSession } from '../../lib/session';
import { Skeleton } from '../../components/ui/states';
import { NoPermission } from '../../components/ui/states';
import { canOpen, type FeatureRoute } from '../routes';

/**
 * Anonymous users go to sign-in, remembering where they were heading. A visitor arriving at the bare
 * root sees the public landing page first.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const location = useLocation();
  const journey = location.pathname === '/' && journeyPathFromHash(location.hash);
  if (journey) return <Navigate to={journey} replace />;
  if (status === 'loading')
    return (
      <div className="flex min-h-dvh items-center justify-center" aria-busy="true">
        <Skeleton className="h-10 w-48" />
      </div>
    );
  if (status === 'anonymous') {
    if (location.pathname === '/' && !location.search) return <Navigate to="/welcome" replace />;
    return <Navigate to="/sign-in" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}

/** Pages a position cannot open show a clear no-access state (links to them are already hidden). */
export function RequireCapability({ route, children }: { route: FeatureRoute; children: ReactNode }) {
  const { can, me } = useSession();
  if (!canOpen(route, can, Boolean(me?.demo))) return <NoPermission />;
  return <>{children}</>;
}
