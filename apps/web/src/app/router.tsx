import { Suspense } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { Skeleton } from '../components/ui/states';
import { AppShell } from './shell/AppShell';
import { SignInPage } from './auth/SignInPage';
import { RequireAuth, RequireCapability } from './auth/guards';
import { NotFoundPage } from './pages/NotFoundPage';
import { featureRoutes } from './routes';

export const routeObjects: RouteObject[] = [
  { path: '/sign-in', element: <SignInPage /> },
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
