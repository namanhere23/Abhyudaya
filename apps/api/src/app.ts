import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { jsonSchemaTransform, serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { sql } from 'drizzle-orm';
import { uuidv7 } from '@khel/core';
import type { Db } from '@khel/db';
import {
  createDevAdapters,
  createNarrativeWriter,
  createOtpVerifier,
  createSheetExtractor,
  ExpoPushAdapter,
  MemoryPushAdapter,
  MemoryEmailAdapter,
  MemoryWhatsAppAdapter,
  DiskFileStorage,
  MemoryFileStorage,
  type Adapters,
} from './adapters';
import type { Env } from './env';
import { TooManyRequestsError } from './lib/errors';
import { TokenSigner } from './lib/tokens';
import { adminRoutes } from './modules/admin/routes';
import { authRoutes } from './modules/auth/routes';
import { AuthService } from './modules/auth/service';
import { configRoutes } from './modules/config/routes';
import { ConfigService } from './modules/config/service';
import { usersRoutes } from './modules/users/routes';
import { searchRoutes } from './modules/search/routes';
import { FeedbackContext } from './modules/assessment/context';
import { assessmentRoutes } from './modules/assessment/routes';
import { analyticsRoutes } from './modules/analytics/routes';
import { competitionRoutes } from './modules/competition/routes';
import { alertRoutes } from './modules/alerts/routes';
import { AlertEngine } from './modules/alerts/engine';
import { CaseService } from './modules/alerts/cases';
import { NotificationService } from './modules/notifications/service';
import { notificationRoutes } from './modules/notifications/routes';
import { EscalationJob } from './jobs/escalation';
import { talentRoutes } from './modules/talent/routes';
import { TalentRunner } from './modules/talent/signals';
import { Watchlist } from './modules/talent/watchlist';
import { Nominations } from './modules/talent/nominations';
import { Selections } from './modules/talent/selections';
import { Trials } from './modules/talent/trials';
import { coachingRoutes } from './modules/coaching/routes';
import { CoachReviewRunner } from './modules/coaching/runner';
import { CoachReviews } from './modules/coaching/reviews';
import { CoachProfile } from './modules/coaching/profile';
import { CoachDevelopment } from './modules/coaching/development';
import { gamificationRoutes } from './modules/gamification/routes';
import { GamificationRunner } from './modules/gamification/runner';
import { GamificationProfiles } from './modules/gamification/profile';
import { Leaderboards } from './modules/gamification/leaderboards';
import { dashboardRoutes } from './modules/dashboards/routes';
import { DashboardService } from './modules/dashboards/service';
import { SavedViews } from './modules/dashboards/saved-views';
import { facilityRoutes } from './modules/facilities/routes';
import { strategyRoutes } from './modules/strategy/routes';
import { roadmapRoutes } from './modules/strategy/chat';
import { wearableRoutes } from './modules/wearables/routes';
import { FacilityMonitor } from './modules/facilities/service';
import { dataQualityRoutes } from './modules/data-quality/routes';
import { DataQualityService } from './modules/data-quality/service';
import { reportRoutes } from './modules/reports/routes';
import { ReportService } from './modules/reports/service';
import { NarrativeService } from './modules/narratives/service';
import { narrativeRoutes } from './modules/narratives/routes';
import { VideoService } from './modules/video/service';
import { videoRoutes } from './modules/video/routes';
import { drillRoutes } from './modules/drills/routes';
import { handoverRoutes } from './modules/handovers/routes';
import { PushUpCoach } from './modules/video/coaching';
import { MatchService } from './modules/match/service';
import { MatchCoach } from './modules/match/insights';
import { matchRoutes } from './modules/match/routes';
import { portalRoutes } from './modules/portal/routes';
import { governanceRoutes } from './modules/governance/routes';
import { masterDataRoutes } from './modules/admin/master/routes';
import { exportRoutes } from './modules/exports/routes';
import { ExportService } from './modules/exports/service';
import { FeedbackSurveys } from './modules/coaching/surveys';
import { CoachService } from './modules/registry/coaches';
import { InstitutionService } from './modules/registry/institutions';
import { CompetitionResults } from './modules/competition/results';
import { athleteInsightsRoutes } from './modules/athlete-insights/routes';
import { AssessmentService } from './modules/assessment/service';
import { syncRoutes } from './modules/sync/routes';
import { SyncService } from './modules/sync/service';
import { TrainingService } from './modules/training/service';
import { ConsentService } from './modules/registry/consent';
import { QrService } from './modules/registry/qr';
import { registryRoutes } from './modules/registry/routes';
import { trainingRoutes } from './modules/training/routes';
import { AuditService } from './plugins/audit';
import { AnalyticsRunner } from './jobs/analytics/runner';
import { errorsPlugin } from './plugins/errors';
import { requestHooksPlugin } from './plugins/request-hooks';
import { API_PREFIX, securityPlugin } from './plugins/security';
import { PolicyService } from './policy/service';
import { PUBLIC } from './policy/types';
import type { Services } from './types';
import './types';

export const API_VERSION = '0.7.0';

export interface BuildAppOptions {
  db: Db;
  env: Env;
  adapters?: Adapters;
  /** Extra route plugins registered under /api/v1 (tests, later phases). */
  modules?: ((app: FastifyInstance) => Promise<void>)[];
}

/**
 * The one backend for web and mobile (AGENTS.md §1). Modules register under /api/v1; every route
 * declares a permission, every error is a problem document, every write is audited.
 */
export async function buildApp(opts: BuildAppOptions): Promise<FastifyInstance> {
  const { db, env } = opts;
  const app = Fastify({
    logger:
      env.LOG_LEVEL === 'silent'
        ? false
        : {
            level: env.LOG_LEVEL,
            redact: [
              'req.headers.authorization',
              'req.body.password',
              'req.body.code',
              'req.body.pin',
              'req.body.refreshToken',
            ],
          },
    genReqId: () => uuidv7(),
    requestIdHeader: 'x-request-id',
    trustProxy: true,
    bodyLimit: 1_048_576,
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.addHook('onSend', async (req, reply, payload) => {
    reply.header('x-request-id', req.id);
    return payload;
  });

  const given = opts.adapters ?? createDevAdapters((m) => app.log.info(m));
  const adapters: Adapters = {
    ...given,
    storage:
      given.storage ??
      (env.FILE_STORAGE_DIR ? new DiskFileStorage(env.FILE_STORAGE_DIR) : new MemoryFileStorage()),
    sheetExtractor: given.sheetExtractor ?? createSheetExtractor(env),
    narrativeWriter: given.narrativeWriter ?? createNarrativeWriter(env),
    push:
      given.push ??
      (env.PUSH_PROVIDER === 'expo'
        ? new ExpoPushAdapter(fetch, env.EXPO_PUSH_ACCESS_TOKEN)
        : new MemoryPushAdapter()),
    whatsapp: given.whatsapp ?? new MemoryWhatsAppAdapter(),
    email: given.email ?? new MemoryEmailAdapter(),
    otp: given.otp ?? createOtpVerifier(env),
  };
  const config = new ConfigService(db);
  const tokens = new TokenSigner(env.JWT_SECRET, env.JWT_ISSUER);
  const audit = new AuditService(db);
  const policy = new PolicyService(db, config);
  const consent = new ConsentService(db, env, config, adapters);
  const training = new TrainingService(db, policy, audit, consent, config);
  const assessment = new AssessmentService(policy, audit, consent, new FeedbackContext(db, config));
  const competition = new CompetitionResults(db, policy, audit, consent, config, adapters.storage!);
  const notifications = new NotificationService(db, config, {
    sms: adapters.sms,
    push: adapters.push!,
    whatsapp: adapters.whatsapp!,
  });
  const talentRunner = new TalentRunner(db, config);
  const qr = new QrService(env.QR_SIGNING_SECRET, env.QR_WEB_ORIGIN);
  const narratives = new NarrativeService(
    db,
    policy,
    config,
    new DashboardService(db, policy, config, new InstitutionService(db, policy, config)),
    adapters.narrativeWriter,
  );
  const services: Services = {
    db,
    env,
    adapters,
    config,
    tokens,
    audit,
    policy,
    auth: new AuthService(db, env, config, adapters, tokens, audit),
    training,
    assessment,
    consent,
    qr,
    sync: new SyncService(db, policy, config, training, assessment, competition),
    analyticsRunner: new AnalyticsRunner(db, config, env.DEMO_MODE),
    competition,
    notifications,
    alerts: new AlertEngine(db, config, notifications),
    cases: new CaseService(db, policy, config),
    escalation: new EscalationJob(db, config, notifications),
    talentRunner,
    watchlist: new Watchlist(db, policy, talentRunner),
    nominations: new Nominations(db, policy, config, notifications),
    selections: new Selections(db, policy, config, audit, notifications),
    trials: new Trials(db, policy, config, audit),
    coachReviewRunner: new CoachReviewRunner(
      db,
      config,
      notifications,
      new InstitutionService(db, policy, config),
    ),
    coachReviews: new CoachReviews(db, policy, config),
    coachProfile: new CoachProfile(db, config, new CoachService(db, policy, qr, config)),
    coachDevelopment: new CoachDevelopment(db, policy, config, notifications),
    feedbackSurveys: new FeedbackSurveys(db, policy, config),
    gamificationRunner: new GamificationRunner(db, config, notifications),
    gamificationProfiles: new GamificationProfiles(db, policy, config),
    leaderboards: new Leaderboards(db, policy, config),
    dashboards: new DashboardService(db, policy, config, new InstitutionService(db, policy, config)),
    savedViews: new SavedViews(db),
    facilityMonitor: new FacilityMonitor(db, policy, config),
    dataQuality: new DataQualityService(db, policy, notifications),
    reports: new ReportService(
      db,
      policy,
      config,
      adapters.storage!,
      adapters.email!,
      new DashboardService(db, policy, config, new InstitutionService(db, policy, config)),
      new CoachProfile(db, config, new CoachService(db, policy, qr, config)),
      new CoachReviews(db, policy, config),
      narratives,
    ),
    narratives,
    videos: new VideoService(
      db,
      policy,
      config,
      consent,
      assessment,
      adapters.storage!,
      new PushUpCoach(db, env),
    ),
    matches: new MatchService(db, policy, config, consent, new MatchCoach(db, env)),
    exportsService: new ExportService(
      db,
      policy,
      config,
      adapters.storage!,
      new DashboardService(db, policy, config, new InstitutionService(db, policy, config)),
      notifications,
    ),
  };
  app.decorate('services', services);

  await app.register(errorsPlugin);
  await app.register(cors, {
    origin: env.CORS_ORIGINS.split(',').map((o) => o.trim()),
    credentials: true,
    // The plugin's default is GET, HEAD and POST only, which silently blocks browser PUT/PATCH/DELETE.
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: [
      'authorization',
      'content-type',
      'idempotency-key',
      'if-none-match',
      'accept-language',
      'x-khel-signature',
    ],
    exposedHeaders: ['etag', 'x-request-id', 'retry-after', 'idempotent-replay'],
  });
  await app.register(securityPlugin);
  await app.register(rateLimit, {
    global: true,
    hook: 'preHandler',
    max: env.RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    keyGenerator: (req) => req.user?.userId ?? req.ip,
    errorResponseBuilder: (_req, ctx) => new TooManyRequestsError(Math.ceil(ctx.ttl / 1000)),
  });
  await app.register(requestHooksPlugin);

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Abhyudaya API',
        version: API_VERSION,
        description:
          'One REST API for the Abhyudaya web console and mobile app. Errors are RFC 9457 problem details.',
      },
      servers: [{ url: '/' }],
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  app.get('/health', { schema: { hide: true } }, async () => ({ status: 'ok' }));

  await app.register(
    async (api) => {
      api.get('/health', {
        schema: { tags: ['system'], summary: 'Liveness and database check' },
        config: { permission: PUBLIC },
        handler: async () => {
          await db.execute(sql`select 1`);
          return { status: 'ok', version: API_VERSION, demo: env.DEMO_MODE };
        },
      });
      await api.register(authRoutes);
      await api.register(usersRoutes);
      await api.register(configRoutes);
      await api.register(adminRoutes);
      await api.register(searchRoutes);
      await api.register(syncRoutes);
      await api.register(registryRoutes);
      await api.register(trainingRoutes);
      await api.register(assessmentRoutes);
      await api.register(analyticsRoutes);
      await api.register(athleteInsightsRoutes);
      await api.register(competitionRoutes);
      await api.register(alertRoutes);
      await api.register(notificationRoutes);
      await api.register(talentRoutes);
      await api.register(coachingRoutes);
      await api.register(gamificationRoutes);
      await api.register(dashboardRoutes);
      await api.register(facilityRoutes);
      await api.register(strategyRoutes);
      await api.register(roadmapRoutes);
      await api.register(wearableRoutes);
      await api.register(dataQualityRoutes);
      await api.register(reportRoutes);
      await api.register(exportRoutes);
      await api.register(narrativeRoutes);
      await api.register(videoRoutes);
      await api.register(drillRoutes);
      await api.register(handoverRoutes);
      await api.register(matchRoutes);
      await api.register(portalRoutes);
      await api.register(governanceRoutes);
      await api.register(masterDataRoutes);
      for (const mod of opts.modules ?? []) await api.register(mod);
    },
    { prefix: API_PREFIX },
  );

  return app;
}
