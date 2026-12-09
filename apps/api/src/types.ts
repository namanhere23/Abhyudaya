import type { Db } from '@khel/db';
import type { Adapters } from './adapters';
import type { Env } from './env';
import type { TokenSigner } from './lib/tokens';
import type { AssessmentService } from './modules/assessment/service';
import type { AuthService } from './modules/auth/service';
import type { ConfigService } from './modules/config/service';
import type { ConsentService } from './modules/registry/consent';
import type { QrService } from './modules/registry/qr';
import type { SyncService } from './modules/sync/service';
import type { TrainingService } from './modules/training/service';
import type { AuditService } from './plugins/audit';
import type { AnalyticsRunner } from './jobs/analytics/runner';
import type { PolicyService } from './policy/service';
import type { AuthUser, GrantRule } from './policy/types';
import type { CompetitionResults } from './modules/competition/results';
import type { AlertEngine } from './modules/alerts/engine';
import type { CaseService } from './modules/alerts/cases';
import type { NotificationService } from './modules/notifications/service';
import type { EscalationJob } from './jobs/escalation';
import type { TalentRunner } from './modules/talent/signals';
import type { Watchlist } from './modules/talent/watchlist';
import type { Nominations } from './modules/talent/nominations';
import type { Selections } from './modules/talent/selections';
import type { Trials } from './modules/talent/trials';
import type { GamificationRunner } from './modules/gamification/runner';
import type { GamificationProfiles } from './modules/gamification/profile';
import type { Leaderboards } from './modules/gamification/leaderboards';
import type { DashboardService } from './modules/dashboards/service';
import type { SavedViews } from './modules/dashboards/saved-views';
import type { FacilityMonitor } from './modules/facilities/service';
import type { DataQualityService } from './modules/data-quality/service';
import type { ReportService } from './modules/reports/service';
import type { ExportService } from './modules/exports/service';
import type { CoachReviewRunner } from './modules/coaching/runner';
import type { CoachReviews } from './modules/coaching/reviews';
import type { CoachProfile } from './modules/coaching/profile';
import type { CoachDevelopment } from './modules/coaching/development';
import type { FeedbackSurveys } from './modules/coaching/surveys';
import type { NarrativeService } from './modules/narratives/service';
import type { VideoService } from './modules/video/service';
import type { MatchService } from './modules/match/service';

export interface Services {
  db: Db;
  env: Env;
  adapters: Adapters;
  config: ConfigService;
  policy: PolicyService;
  audit: AuditService;
  tokens: TokenSigner;
  auth: AuthService;
  training: TrainingService;
  assessment: AssessmentService;
  consent: ConsentService;
  qr: QrService;
  sync: SyncService;
  analyticsRunner: AnalyticsRunner;
  competition: CompetitionResults;
  notifications: NotificationService;
  alerts: AlertEngine;
  cases: CaseService;
  escalation: EscalationJob;
  talentRunner: TalentRunner;
  watchlist: Watchlist;
  nominations: Nominations;
  selections: Selections;
  trials: Trials;
  coachReviewRunner: CoachReviewRunner;
  coachReviews: CoachReviews;
  coachProfile: CoachProfile;
  coachDevelopment: CoachDevelopment;
  feedbackSurveys: FeedbackSurveys;
  gamificationRunner: GamificationRunner;
  gamificationProfiles: GamificationProfiles;
  leaderboards: Leaderboards;
  dashboards: DashboardService;
  savedViews: SavedViews;
  facilityMonitor: FacilityMonitor;
  dataQuality: DataQualityService;
  reports: ReportService;
  exportsService: ExportService;
  narratives: NarrativeService;
  videos: VideoService;
  matches: MatchService;
}

export interface RouteAuditConfig {
  /** Object type recorded in the audit event (defaults to the first path segment). */
  object?: string;
  /** Action name (defaults to "<METHOD> <route>"). */
  action?: string;
  /** Audit successful reads too (sensitive views, FR-ADM-03). */
  sensitive?: boolean;
}

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Capability, alternatives as 'a|b', or 'public' / 'authenticated'. Mandatory on every /api/v1 route. */
    permission?: string;
    audit?: RouteAuditConfig | false;
    /** Routes with live object authorization handle their own replay checks. */
    idempotency?: false;
    /** Google authenticates this callback using its own bearer and payload signature. */
    googleWebhook?: true;
  }
  interface FastifyInstance {
    services: Services;
    /** Every /api/v1 route with its declared permission, collected at registration (security sweep). */
    routeInventory: { method: string; url: string; permission: string }[];
  }
  interface FastifyRequest {
    user: AuthUser | null;
    /** Rule of the route's capability for the current user (own, inst, dist, …). */
    grantRule: GrantRule | null;
    /** Filled by handlers so the audit hook can record what was created/changed. */
    auditContext: { objectId?: string; details?: Record<string, unknown> };
    idempotencyKey: string | null;
  }
}
