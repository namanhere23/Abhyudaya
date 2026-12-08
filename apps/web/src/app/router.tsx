import { lazy, Suspense } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { Skeleton } from '../components/ui/states';
import { AppShell } from './shell/AppShell';
import { RequireAuth, RequireCapability } from './auth/guards';
import { NotFoundPage } from './pages/NotFoundPage';
import { featureRoutes } from './routes';

// The public landing page carries the 3D story; it is its own chunk so the console never downloads it.
const LandingPage = lazy(() =>
  import('../features/landing/LandingPage').then((m) => ({ default: m.LandingPage })),
);
const SignInPage = lazy(() => import('./auth/SignInPage').then((m) => ({ default: m.SignInPage })));

export const routeObjects: RouteObject[] = [
  {
    path: '/sign-in',
    element: (
      <Suspense fallback={<Skeleton className="h-64" />}>
        <SignInPage />
      </Suspense>
    ),
  },
  {
    path: '/welcome',
    element: (
      <Suspense fallback={<div className="min-h-dvh bg-[var(--ab-chalk-950)]" />}>
        <LandingPage />
      </Suspense>
    ),
  },
  {
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      ...featureRoutes.map((r) => ({
        path: r.path,
        element: (
          <RequireCapability route={r}>
            <Suspense fallback={<Skeleton className="h-64" />}>{r.element}</Suspense>
          </RequireCapability>
        ),
      })),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const createRouter = () => createBrowserRouter(routeObjects);
