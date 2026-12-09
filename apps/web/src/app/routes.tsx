/**
 * Route and navigation registry (AGENTS.md §5: append-only registration point). Feature phases add one
 * entry per page; navigation is filtered by the active position's capabilities, so a role never sees a
 * link it cannot open.
 */
import { lazy, type ReactNode } from 'react';
import { useSession } from '../lib/session';
import {
  Activity,
  Archive,
  BadgeCheck,
  BellRing,
  Building2,
  CalendarCheck,
  CalendarClock,
  DatabaseZap,
  FileBarChart,
  ClipboardCheck,
  ClipboardList,
  Cpu,
  FileSearch,
  FlaskConical,
  Flag,
  Gavel,
  GraduationCap,
  HandHelping,
  HeartHandshake,
  HeartPulse,
  Medal,
  House,
  Inbox,
  LayoutDashboard,
  Library,
  Lightbulb,
  LockKeyhole,
  MessageSquareHeart,
  MessageSquareWarning,
  Palette,
  Radar,
  ScrollText,
  ShieldCheck,
  SirenIcon,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trophy,
  Warehouse,
  UserCog,
  UserPen,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
const CameraDrillPage = lazy(() => import('../features/drills/CameraDrillPage').then((m) => ({ default: m.CameraDrillPage })));

// Pages load on demand so the first screen stays small on low-end phones (charts and tables are heavy).
const HomePage = lazy(() => import('./pages/HomePage').then((m) => ({ default: m.HomePage })));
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
const CorrectionsPage = lazy(() => registry().then((m) => ({ default: m.CorrectionsPage })));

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
// P12 competitions
const competitions = () => import('../features/competitions');
const CompetitionsPage = lazy(() => competitions().then((m) => ({ default: m.CompetitionsPage })));
const CompetitionPage = lazy(() => competitions().then((m) => ({ default: m.CompetitionPage })));
const ExtractionPage = lazy(() => competitions().then((m) => ({ default: m.ExtractionPage })));
const CompetitionQueuePage = lazy(() => competitions().then((m) => ({ default: m.VerificationQueuePage })));
// P13 alerts and notifications
const alerts = () => import('../features/alerts');
const InboxPage = lazy(() => alerts().then((m) => ({ default: m.InboxPage })));
const NotificationsPage = lazy(() => alerts().then((m) => ({ default: m.NotificationsPage })));
const AlertRulesPage = lazy(() => alerts().then((m) => ({ default: m.AlertRulesPage })));
const WhatWorksPage = lazy(() => alerts().then((m) => ({ default: m.WhatWorksPage })));
const VideoComparePage = lazy(() =>
  import('../features/video').then((m) => ({ default: m.VideoComparePage })),
);
// P25 match analysis
const match = () => import('../features/match');
const MatchListPage = lazy(() => match().then((m) => ({ default: m.MatchListPage })));
const MatchPage = lazy(() => match().then((m) => ({ default: m.MatchPage })));
const NewMatchPage = lazy(() => match().then((m) => ({ default: m.NewMatchPage })));
// P14 talent, selection and trials
const talent = () => import('../features/talent');
const WatchlistPage = lazy(() => talent().then((m) => ({ default: m.WatchlistPage })));
const TalentAthletePage = lazy(() => talent().then((m) => ({ default: m.TalentAthletePage })));
const NominationsPage = lazy(() => talent().then((m) => ({ default: m.NominationsPage })));
const SelectionsPage = lazy(() => talent().then((m) => ({ default: m.SelectionsPage })));
const SelectionPage = lazy(() => talent().then((m) => ({ default: m.SelectionPage })));
const TrialsPage = lazy(() => talent().then((m) => ({ default: m.TrialsPage })));
const TrialPage = lazy(() => talent().then((m) => ({ default: m.TrialPage })));
// P15 coach development
const coaching = () => import('../features/coaching');
const CoachFunnelPage = lazy(() => coaching().then((m) => ({ default: m.CoachFunnelPage })));
const CoachDevelopmentPage = lazy(() => coaching().then((m) => ({ default: m.CoachDevelopmentPage })));
const MyDevelopmentPage = lazy(() => coaching().then((m) => ({ default: m.MyDevelopmentPage })));
const CoachRequestsPage = lazy(() => coaching().then((m) => ({ default: m.CoachRequestsPage })));
const SurveyPage = lazy(() => coaching().then((m) => ({ default: m.SurveyPage })));
const gamification = () => import('../features/gamification');
const AchievementsPage = lazy(() => gamification().then((m) => ({ default: m.AchievementsPage })));
const AthleteAchievementsPage = lazy(() =>
  gamification().then((m) => ({ default: m.AthleteAchievementsPage })),
);
const CoachAchievementsPage = lazy(() => gamification().then((m) => ({ default: m.CoachAchievementsPage })));

const DashboardPage = lazy(() =>
  import('../features/dashboards').then((m) => ({ default: m.DashboardPage })),
);
const FacilitiesPage = lazy(() =>
  import('../features/facilities').then((m) => ({ default: m.FacilitiesPage })),
);
const DataQualityPage = lazy(() =>
  import('../features/data-quality').then((m) => ({ default: m.DataQualityPage })),
);
const ReportsPage = lazy(() => import('../features/reports').then((m) => ({ default: m.ReportsPage })));
const ReportNarrativesPage = lazy(() =>
  import('../features/narratives').then((m) => ({ default: m.ReportNarrativesPage })),
);

const AnalyticsRunsPage = lazy(() =>
  import('../features/analytics').then((m) => ({ default: m.AnalyticsRunsPage })),
);

// P19 portal, privacy and administration
function GrievanceDestination() {
  const { can } = useSession();
  return can('portal.view') ? <PortalPage section="grievances" /> : <GrievancesPage />;
}

const PortalPage = lazy(() => import('../features/portal').then((m) => ({ default: m.PortalPage })));
const governance = () => import('../features/governance');
const GrievancesPage = lazy(() => governance().then((m) => ({ default: m.GrievancesPage })));
const PrivacyPage = lazy(() => governance().then((m) => ({ default: m.PrivacyPage })));
const admin = () => import('../features/admin');
const UsersPage = lazy(() => admin().then((m) => ({ default: m.UsersPage })));
const MasterDataPage = lazy(() => admin().then((m) => ({ default: m.MasterDataPage })));
const FlagsPage = lazy(() => admin().then((m) => ({ default: m.FlagsPage })));
const AuditPage = lazy(() => admin().then((m) => ({ default: m.AuditPage })));
const DataExportPage = lazy(() => admin().then((m) => ({ default: m.DataExportPage })));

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

const PlanningPage = lazy(() => import('../features/strategy/PlanningPage'));
const CompetitionChat = lazy(() => import('../features/strategy/CompetitionChat'));
const WearablesPage = lazy(() => import('../features/wearables/WearablesPage'));
const CardJourneyPage = lazy(() => import('../features/registry/CardJourneyPage'));
export const featureRoutes: FeatureRoute[] = [
  { path: '/drills', element: <CameraDrillPage />, anyOf: ['video.capture'], nav: { labelKey: 'nav.cameraDrills', icon: Timer, order: 6 } },
  { path: '/journey/:payload', element: <CardJourneyPage />, anyOf: ['athletes.view', 'coaches.view'] },
  {
    path: '/wearables',
    element: <WearablesPage />,
    anyOf: ['wearables.view', 'wearables.cohort'],
  },
  {
    path: '/wearables/cohort',
    element: <WearablesPage />,
    anyOf: ['wearables.cohort'],
    nav: { labelKey: 'wearable.title', icon: HeartPulse, order: 70 },
  },
  { path: '/strategy', element: <CompetitionChat />, anyOf: ['strategy.chat'], nav: { labelKey: 'roadmap.title', icon: Lightbulb, order: 71 } },
  { path: '/strategy/scenarios', element: <PlanningPage />, anyOf: ['strategy.plan'] },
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
  {
    path: '/registry/import',
    element: <ImportPage />,
    anyOf: ['athletes.manage', 'coaches.manage', 'results.enter'],
  },
  {
    path: '/registry/corrections',
    element: <CorrectionsPage />,
    anyOf: ['corrections.decide'],
    nav: { labelKey: 'nav.corrections', icon: UserPen, order: 32 },
  },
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
  // P12 competitions
  {
    path: '/competitions',
    element: <CompetitionsPage />,
    anyOf: ['competitions.view'],
    nav: { labelKey: 'nav.competitions', icon: Trophy, order: 60 },
  },
  {
    path: '/competitions/verification',
    element: <CompetitionQueuePage />,
    anyOf: ['results.verify'],
    nav: { labelKey: 'nav.competitionVerification', icon: BadgeCheck, order: 62 },
  },
  { path: '/competitions/:id', element: <CompetitionPage />, anyOf: ['competitions.view'] },
  {
    path: '/competitions/:id/extractions/:jobId',
    element: <ExtractionPage />,
    anyOf: ['competitions.manage'],
  },
  // P13 alerts and notifications
  {
    path: '/alerts',
    element: <InboxPage />,
    anyOf: ['cases.manage'],
    nav: { labelKey: 'nav.alerts', icon: BellRing, order: 3, primary: true },
  },
  { path: '/alerts/:id', element: <InboxPage />, anyOf: ['cases.manage'] },
  {
    path: '/alerts/what-works',
    element: <WhatWorksPage />,
    anyOf: ['cases.manage'],
    nav: { labelKey: 'nav.whatWorks', icon: Lightbulb, order: 4 },
  },
  { path: '/notifications', element: <NotificationsPage /> },
  { path: '/videos/compare', element: <VideoComparePage />, anyOf: ['video.view'] },
  // P14 talent, selection and trials
  {
    path: '/talent',
    element: <WatchlistPage />,
    anyOf: ['talent.nominate'],
    nav: { labelKey: 'nav.talent', icon: Sparkles, order: 64 },
  },
  { path: '/talent/athletes/:id', element: <TalentAthletePage />, anyOf: ['talent.nominate'] },
  {
    path: '/talent/nominations',
    element: <NominationsPage />,
    anyOf: ['talent.nominate'],
    nav: { labelKey: 'nav.talentNominations', icon: Inbox, order: 65 },
  },
  {
    path: '/talent/selections',
    element: <SelectionsPage />,
    anyOf: ['selection.manage', 'selection.panel'],
    nav: { labelKey: 'nav.selections', icon: Gavel, order: 66 },
  },
  {
    path: '/talent/selections/:id',
    element: <SelectionPage />,
    anyOf: ['selection.manage', 'selection.panel'],
  },
  {
    path: '/talent/trials',
    element: <TrialsPage />,
    anyOf: ['trials.manage'],
    nav: { labelKey: 'nav.trials', icon: Timer, order: 67 },
  },
  { path: '/talent/trials/:id', element: <TrialPage />, anyOf: ['trials.manage'] },
  // P15 coach development
  {
    path: '/coaching',
    element: <CoachFunnelPage />,
    anyOf: ['coach_dev.manage'],
    nav: { labelKey: 'nav.coaching', icon: GraduationCap, order: 68 },
  },
  {
    path: '/coaching/me',
    element: <MyDevelopmentPage />,
    anyOf: ['coach_dev.self'],
    nav: { labelKey: 'nav.myDevelopment', icon: GraduationCap, order: 68 },
  },
  {
    path: '/coaching/requests',
    element: <CoachRequestsPage />,
    anyOf: ['coach_dev.manage', 'coach_dev.self'],
    nav: { labelKey: 'nav.coachRequests', icon: HandHelping, order: 69 },
  },
  {
    path: '/coaching/survey',
    element: <SurveyPage />,
    anyOf: ['feedback.respond'],
    nav: { labelKey: 'nav.coachFeedback', icon: MessageSquareHeart, order: 70 },
  },
  { path: '/coaches/:id/development', element: <CoachDevelopmentPage />, anyOf: ['coach_dev.view'] },
  // P16 gamification
  {
    path: '/achievements',
    element: <AchievementsPage />,
    anyOf: ['gamification.view'],
    nav: { labelKey: 'nav.gamification', icon: Medal, order: 71 },
  },
  { path: '/athletes/:id/achievements', element: <AthleteAchievementsPage />, anyOf: ['gamification.view'] },
  { path: '/coaches/:id/achievements', element: <CoachAchievementsPage />, anyOf: ['gamification.view'] },
  {
    path: '/admin/alert-rules',
    element: <AlertRulesPage />,
    anyOf: ['config.manage'],
    nav: { labelKey: 'nav.alertRules', icon: SirenIcon, order: 905, group: 'admin' },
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
  {
    path: '/dashboard',
    element: <DashboardPage />,
    anyOf: ['dashboards.view'],
    nav: { labelKey: 'nav.dashboard', icon: LayoutDashboard, order: 2 },
  },
  {
    path: '/facilities',
    element: <FacilitiesPage />,
    anyOf: ['dashboards.view'],
    nav: { labelKey: 'nav.facilities', icon: Warehouse, order: 72 },
  },
  {
    path: '/data-quality',
    element: <DataQualityPage />,
    anyOf: ['dq.workbench'],
    nav: { labelKey: 'nav.dataQuality', icon: DatabaseZap, order: 73 },
  },
  {
    path: '/reports',
    element: <ReportsPage />,
    anyOf: ['reports.generate', 'data.export', 'exports.approve'],
    nav: { labelKey: 'nav.reports', icon: FileBarChart, order: 74 },
  },
  {
    path: '/narratives',
    element: <ReportNarrativesPage />,
    anyOf: ['narratives.approve'],
    nav: { labelKey: 'nav.narratives', icon: ScrollText, order: 75 },
  },
  // P19 portal, privacy and administration
  {
    path: '/portal',
    element: <PortalPage />,
    anyOf: ['portal.view'],
    nav: { labelKey: 'nav.portal', icon: HeartHandshake, order: 1, primary: true },
  },
  {
    path: '/portal/grievances',
    element: <GrievanceDestination />,
    anyOf: ['portal.view', 'grievances.submit'],
  },
  {
    path: '/portal/requests',
    element: <PortalPage section="requests" />,
    anyOf: ['portal.view'],
  },
  {
    path: '/grievances',
    element: <GrievancesPage />,
    anyOf: ['grievances.handle'],
    nav: { labelKey: 'nav.grievances', icon: MessageSquareWarning, order: 76 },
  },
  {
    path: '/privacy',
    element: <PrivacyPage />,
    anyOf: ['dpr.handle', 'consent.manage'],
    nav: { labelKey: 'nav.privacy', icon: LockKeyhole, order: 77 },
  },
  {
    path: '/admin/users',
    element: <UsersPage />,
    anyOf: ['users.manage'],
    nav: { labelKey: 'nav.users', icon: UserCog, order: 901, group: 'admin' },
  },
  {
    path: '/admin/master-data',
    element: <MasterDataPage />,
    anyOf: ['config.manage'],
    nav: { labelKey: 'nav.masterData', icon: Library, order: 902, group: 'admin' },
  },
  {
    path: '/admin/flags',
    element: <FlagsPage />,
    anyOf: ['config.manage'],
    nav: { labelKey: 'nav.flags', icon: Flag, order: 903, group: 'admin' },
  },
  {
    path: '/admin/audit',
    element: <AuditPage />,
    anyOf: ['audit.view'],
    nav: { labelKey: 'nav.audit', icon: FileSearch, order: 906, group: 'admin' },
  },
  {
    path: '/admin/export',
    element: <DataExportPage />,
    anyOf: ['config.manage'],
    nav: { labelKey: 'nav.dataExport', icon: Archive, order: 907, group: 'admin' },
  },
  // P25 match analysis
  {
    path: '/match-analysis',
    element: <MatchListPage />,
    anyOf: ['video.capture', 'video.view'],
    nav: { labelKey: 'nav.matchAnalysis', icon: Radar, order: 63 },
  },
  { path: '/match-analysis/new', element: <NewMatchPage />, anyOf: ['video.capture'] },
  { path: '/match-analysis/:id', element: <MatchPage />, anyOf: ['video.capture', 'video.view'] },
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
