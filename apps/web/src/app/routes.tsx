/**
 * Route and navigation registry (AGENTS.md §5: append-only registration point). Feature phases add one
 * entry per page; navigation is filtered by the active position's capabilities, so a role never sees a
 * link it cannot open.
 */
import { lazy, type ReactNode } from 'react';
import {
  Activity,
  Building2,
  CalendarCheck,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Cpu,
  FlaskConical,
  HeartPulse,
  House,
  Palette,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { HomePage } from './pages/HomePage';

// Pages load on demand so the first screen stays small on low-end phones (charts and tables are heavy).
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const DesignSystemPage = lazy(() =>
  import('./pages/DesignSystemPage').then((m) => ({ default: m.DesignSystemPage })),
);

// P07 registry
const registry = () => import('../features/registry');
const AthletesPage = lazy(() => registry().then((m) => ({ default: m.AthletesPage })));
const AthleteProfilePage = lazy(() => registry().then((m) => ({ default: m.AthleteProfilePage })));
const RegisterAthletePage = lazy(() => registry().then((m) => ({ default: m.RegisterAthletePage })));
const CoachesPage = lazy(() => registry().then((m) => ({ default: m.CoachesPage })));
const CoachProfilePage = lazy(() => registry().then((m) => ({ default: m.CoachProfilePage })));
const InstitutionsPage = lazy(() => registry().then((m) => ({ default: m.InstitutionsPage })));
const InstitutionPage = lazy(() => registry().then((m) => ({ default: m.InstitutionPage })));
const SquadPage = lazy(() => registry().then((m) => ({ default: m.SquadPage })));
const ImportPage = lazy(() => registry().then((m) => ({ default: m.ImportPage })));

// P08 training
const training = () => import('../features/training');
const TodayPage = lazy(() => training().then((m) => ({ default: m.TodayPage })));
const SessionsPage = lazy(() => training().then((m) => ({ default: m.SessionsPage })));
const NewSessionPage = lazy(() => training().then((m) => ({ default: m.NewSessionPage })));
const SessionPage = lazy(() => training().then((m) => ({ default: m.SessionPage })));
const SquadTrainingPage = lazy(() => training().then((m) => ({ default: m.SquadTrainingPage })));
const InjuriesPage = lazy(() => training().then((m) => ({ default: m.InjuriesPage })));
const WellnessPage = lazy(() => training().then((m) => ({ default: m.WellnessPage })));

// P09 assessments
const assessments = () => import('../features/assessments');
const EventsPage = lazy(() => assessments().then((m) => ({ default: m.EventsPage })));
const StationPage = lazy(() => assessments().then((m) => ({ default: m.StationPage })));
const VerificationPage = lazy(() => assessments().then((m) => ({ default: m.VerificationPage })));
const DuePage = lazy(() => assessments().then((m) => ({ default: m.DuePage })));
const TestLibraryPage = lazy(() => assessments().then((m) => ({ default: m.TestLibraryPage })));

// P10 analytics
const AnalyticsRunsPage = lazy(() =>
  import('../features/analytics').then((m) => ({ default: m.AnalyticsRunsPage })),
);

export interface FeatureRoute {
  path: string;
  element: ReactNode;
  /** The page opens if the position holds any of these capabilities (none = any signed-in user). */
  anyOf?: string[];
  /** Only in demo mode (design-system gallery, presenter aids). */
  demoOnly?: boolean;
  nav?: {
    labelKey: string;
    icon: LucideIcon;
    /** Lower sorts first. Items marked `primary` fill the phone bottom bar (max 4). */
    order: number;
    primary?: boolean;
    group?: 'work' | 'admin';
  };
}

export const featureRoutes: FeatureRoute[] = [
  { path: '/', element: <HomePage />, nav: { labelKey: 'nav.home', icon: House, order: 0, primary: true } },
  // P07 registry
  {
    path: '/athletes',
    element: <AthletesPage />,
    anyOf: ['athletes.view'],
    nav: { labelKey: 'nav.athletes', icon: Users, order: 10, primary: true },
  },
  { path: '/athletes/new', element: <RegisterAthletePage />, anyOf: ['athletes.manage'] },
  { path: '/athletes/:id', element: <AthleteProfilePage />, anyOf: ['athletes.view'] },
  {
    path: '/coaches',
    element: <CoachesPage />,
    anyOf: ['coaches.view'],
    nav: { labelKey: 'nav.coaches', icon: UserRound, order: 20 },
  },
  { path: '/coaches/:id', element: <CoachProfilePage />, anyOf: ['coaches.view'] },
  {
    path: '/institutions',
    element: <InstitutionsPage />,
    anyOf: ['institutions.view'],
    nav: { labelKey: 'nav.institutions', icon: Building2, order: 30 },
  },
  { path: '/institutions/:id', element: <InstitutionPage />, anyOf: ['institutions.view'] },
  { path: '/squads/:id', element: <SquadPage />, anyOf: ['athletes.view'] },
  { path: '/registry/import', element: <ImportPage />, anyOf: ['athletes.manage', 'coaches.manage'] },
  // P08 training
  {
    path: '/today',
    element: <TodayPage />,
    anyOf: ['training.record'],
    nav: { labelKey: 'nav.today', icon: CalendarCheck, order: 5, primary: true },
  },
  {
    path: '/training',
    element: <SessionsPage />,
    anyOf: ['training.view'],
    nav: { labelKey: 'nav.training', icon: ClipboardList, order: 40 },
  },
  { path: '/training/sessions/new', element: <NewSessionPage />, anyOf: ['training.record'] },
  { path: '/training/sessions/:id', element: <SessionPage />, anyOf: ['training.view'] },
  { path: '/training/squads/:id', element: <SquadTrainingPage />, anyOf: ['training.view'] },
  {
    path: '/training/injuries',
    element: <InjuriesPage />,
    anyOf: ['injuries.record', 'medical.view'],
    nav: { labelKey: 'nav.injuries', icon: Activity, order: 42 },
  },
  {
    path: '/training/wellness',
    element: <WellnessPage />,
    anyOf: ['wellness.submit', 'medical.view'],
    nav: { labelKey: 'nav.wellness', icon: HeartPulse, order: 44 },
  },
  // P09 assessments
  {
    path: '/assessments',
    element: <EventsPage />,
    anyOf: ['results.view'],
    nav: { labelKey: 'nav.testDays', icon: ClipboardCheck, order: 50 },
  },
  { path: '/assessments/events/:id', element: <StationPage />, anyOf: ['results.view'] },
  {
    path: '/assessments/due',
    element: <DuePage />,
    anyOf: ['results.view'],
    nav: { labelKey: 'nav.assessmentsDue', icon: CalendarClock, order: 52 },
  },
  {
    path: '/assessments/verification',
    element: <VerificationPage />,
    anyOf: ['results.verify', 'results.enter'],
    nav: { labelKey: 'nav.verification', icon: ShieldCheck, order: 54 },
  },
  {
    path: '/assessments/tests',
    element: <TestLibraryPage />,
    anyOf: ['results.view', 'tests.manage'],
    nav: { labelKey: 'nav.testLibrary', icon: FlaskConical, order: 56 },
  },
  {
    path: '/admin/analytics',
    element: <AnalyticsRunsPage />,
    anyOf: ['analytics.run'],
    nav: { labelKey: 'nav.analyticsRuns', icon: Cpu, order: 910, group: 'admin' },
  },
  {
    path: '/admin/settings',
    element: <SettingsPage />,
    anyOf: ['config.manage'],
    nav: { labelKey: 'nav2.settings', icon: SlidersHorizontal, order: 900, group: 'admin' },
  },
  {
    path: '/design-system',
    element: <DesignSystemPage />,
    demoOnly: true,
    nav: { labelKey: 'nav2.uiKit', icon: Palette, order: 990, group: 'admin' },
  },
];

export function canOpen(
  route: FeatureRoute,
  can: (cap: string) => string | undefined,
  demo: boolean,
): boolean {
  if (route.demoOnly && !demo) return false;
  return !route.anyOf?.length || route.anyOf.some((c) => can(c) !== undefined);
}

export function navFor(can: (cap: string) => string | undefined, demo: boolean) {
  return featureRoutes
    .filter((r) => r.nav && canOpen(r, can, demo))
    .sort((a, b) => a.nav!.order - b.nav!.order)
    .map((r) => ({ path: r.path, ...r.nav! }));
}
