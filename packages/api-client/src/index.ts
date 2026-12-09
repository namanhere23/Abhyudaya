import {
  SYNC_SIGNATURE_HEADER,
  type MeResponse,
  type Problem,
  type SyncPullResponse,
  type SyncPushRecord,
  type SyncPushResponse,
  type SyncReferencePack,
  type TokenResponse,
} from '@khel/core';
import { registryApi, type RegistryApi } from './registry';
import { strategyApi } from './strategy';
import { drillApi } from './drills';
import { handoverApi } from './handovers';
import { wearablesApi } from './wearables';
export type { StrategyRevision,StrategyAnalysis } from './strategy';
import { trainingApi, type TrainingApi } from './training';
import { assessmentApi, type AssessmentApi } from './assessment';
import { analyticsApi, type AnalyticsApi } from './analytics';
import { competitionApi, type CompetitionApi } from './competition';
import { alertsApi, notificationsApi, type AlertsApi, type NotificationsApi } from './alerts';
import {
  selectionsApi,
  talentApi,
  trialsApi,
  type SelectionsApi,
  type TalentApi,
  type TrialsApi,
} from './talent';
import { insightsApi, type InsightsApi } from './insights';
import { coachingApi, type CoachingApi } from './coaching';
import { gamificationApi, type GamificationApi } from './gamification';
import { dashboardsApi, type DashboardsApi } from './dashboards';
import { narrativesApi, videoApi, type NarrativesApi, type VideoApi } from './media';
import { matchApi, type MatchApi } from './match';
import {
  adminApi,
  governanceApi,
  portalApi,
  type AdminApi,
  type GovernanceApi,
  type PortalApi,
} from './governance';

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

/** Where the client keeps tokens: memory/localStorage on web, SecureStore on mobile. */
export interface TokenStore {
  get(): StoredTokens | null | Promise<StoredTokens | null>;
  set(tokens: StoredTokens | null): void | Promise<void>;
}

export class MemoryTokenStore implements TokenStore {
  private tokens: StoredTokens | null = null;
  get() {
    return this.tokens;
  }
  set(t: StoredTokens | null) {
    this.tokens = t;
  }
}

/** An API failure carrying the server's RFC 9457 problem document. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Problem | null,
  ) {
    super(problem?.detail ?? problem?.title ?? `Request failed (${status})`);
    this.name = 'ApiError';
  }
  /** Field errors keyed by path (e.g. "body.phone") for forms. */
  get fieldErrors(): Record<string, string> {
    return Object.fromEntries((this.problem?.errors ?? []).map((e) => [e.path, e.message]));
  }
}

/** The request could not reach the server (offline, DNS, timeout). Mobile queues writes on this. */
export class NetworkError extends Error {
  constructor(override readonly cause: unknown) {
    super('Cannot reach the server');
    this.name = 'NetworkError';
  }
}

export interface ClientOptions {
  baseUrl: string;
  store: TokenStore;
  fetch?: typeof fetch;
  /** Called when the session cannot be renewed (show the sign-in screen). */
  onSessionExpired?: () => void;
  language?: () => 'en' | 'hi';
}

export interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  /** Makes a POST safe to retry (PRD §16.4). */
  idempotencyKey?: string;
  /** Send the bearer token (default true). */
  auth?: boolean;
  signal?: AbortSignal;
}

export type LoginResult =
  | (TokenResponse & { otpRequired: false })
  | { otpRequired: true; challengeId: string; expiresIn: number; demoCode?: string };

export interface DemoPersona {
  positionId: string;
  title: string;
  titleHi: string | null;
  role: string;
  displayName: string;
  displayNameHi: string | null;
}

/**
 * Typed HTTP client for the Abhyudaya API, shared by web and mobile (AGENTS.md §1). On a 401 it renews
 * the session once (one refresh shared by concurrent requests) and retries.
 */
export class ApiClient {
  private refreshing: Promise<boolean> | null = null;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: ClientOptions) {
    this.fetchImpl = opts.fetch ?? ((...args) => globalThis.fetch(...args));
  }

  /** Whether tokens are stored, i.e. someone signed in on this device. */
  async hasSession(): Promise<boolean> {
    return Boolean(await this.opts.store.get());
  }

  private url(path: string, query?: RequestOptions['query']): string {
    const base = this.opts.baseUrl.replace(/\/$/, '');
    const qs = query
      ? Object.entries(query)
          .filter(([, v]) => v !== undefined && v !== null && v !== '')
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
          .join('&')
      : '';
    return `${base}/api/v1${path}${qs ? `?${qs}` : ''}`;
  }

  private async send(
    method: string,
    path: string,
    o: RequestOptions,
    token: string | null,
  ): Promise<Response> {
    const headers: Record<string, string> = { accept: 'application/json', ...o.headers };
    if (o.body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    if (o.idempotencyKey) headers['idempotency-key'] = o.idempotencyKey;
    const lang = this.opts.language?.();
    if (lang) headers['accept-language'] = lang;
    try {
      return await this.fetchImpl(this.url(path, o.query), {
        method,
        headers,
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        signal: o.signal,
      });
    } catch (err) {
      if ((err as { name?: string }).name === 'AbortError') throw err;
      throw new NetworkError(err);
    }
  }

  /** Sends a request, renewing the access token once on 401. */
  private async exchange(method: string, path: string, o: RequestOptions): Promise<Response> {
    const useAuth = o.auth !== false;
    let tokens = useAuth ? await this.opts.store.get() : null;
    let res = await this.send(method, path, o, tokens?.accessToken ?? null);
    if (res.status === 401 && useAuth && tokens?.refreshToken) {
      if (await this.renew(tokens.refreshToken)) {
        tokens = await this.opts.store.get();
        res = await this.send(method, path, o, tokens?.accessToken ?? null);
      }
    }
    return res;
  }

  async request<T>(method: string, path: string, o: RequestOptions = {}): Promise<T> {
    return this.parse<T>(await this.exchange(method, path, o));
  }

  private async parse<T>(res: Response): Promise<T> {
    if (res.status === 204 || res.status === 304) return undefined as T;
    const text = await res.text();
    const body: unknown = text ? safeJson(text) : null;
    if (!res.ok) throw new ApiError(res.status, isProblem(body) ? body : null);
    return body as T;
  }

  /** Exchanges the refresh token once, even when many requests fail with 401 at the same time. */
  private renew(refreshToken: string): Promise<boolean> {
    if (!this.refreshing) {
      this.refreshing = (async () => {
        try {
          const res = await this.send('POST', '/auth/refresh', { body: { refreshToken } }, null);
          if (!res.ok) throw new ApiError(res.status, null);
          const t = (await res.json()) as TokenResponse;
          await this.opts.store.set({ accessToken: t.accessToken, refreshToken: t.refreshToken });
          return true;
        } catch (err) {
          if (err instanceof NetworkError) return false; // keep tokens: offline is not signed out
          await this.opts.store.set(null);
          this.opts.onSessionExpired?.();
          return false;
        } finally {
          this.refreshing = null;
        }
      })();
    }
    return this.refreshing;
  }

  private async keep(t: TokenResponse): Promise<TokenResponse> {
    await this.opts.store.set({ accessToken: t.accessToken, refreshToken: t.refreshToken });
    return t;
  }

  /** A binary or text download (ID card SVG, import template) as raw bytes. */
  async download(path: string, query?: RequestOptions['query'], body?: unknown): Promise<ArrayBuffer> {
    const res = await this.exchange(body === undefined ? 'GET' : 'POST', path, { query, body, headers: { accept: '*/*' } });
    if (!res.ok) {
      const text = await res.text();
      const body: unknown = text ? safeJson(text) : null;
      throw new ApiError(res.status, isProblem(body) ? body : null);
    }
    return res.arrayBuffer();
  }

  get<T>(path: string, query?: RequestOptions['query'], o: Omit<RequestOptions, 'query'> = {}) {
    return this.request<T>('GET', path, { ...o, query });
  }
  post<T>(path: string, body?: unknown, o: RequestOptions = {}) {
    return this.request<T>('POST', path, { ...o, body });
  }
  put<T>(path: string, body?: unknown, o: RequestOptions = {}) {
    return this.request<T>('PUT', path, { ...o, body });
  }
  patch<T>(path: string, body?: unknown, o: RequestOptions = {}) {
    return this.request<T>('PATCH', path, { ...o, body });
  }
  delete<T>(path: string, o: RequestOptions = {}) {
    return this.request<T>('DELETE', path, o);
  }

  /* --------------------------------- auth --------------------------------- */
  readonly auth = {
    requestOtp: (phone: string) =>
      this.post<{ sent: boolean; expiresIn: number; demoCode?: string }>(
        '/auth/otp/request',
        { phone },
        { auth: false },
      ),
    verifyOtp: async (input: {
      phone: string;
      code: string;
      platform?: 'web' | 'android' | 'ios';
      deviceName?: string;
      positionId?: string;
    }) => this.keep(await this.post<TokenResponse>('/auth/otp/verify', input, { auth: false })),
    login: async (input: {
      login: string;
      password: string;
      platform?: 'web' | 'android' | 'ios';
      deviceName?: string;
    }) => {
      const r = await this.post<LoginResult>('/auth/login', input, { auth: false });
      if (!r.otpRequired) await this.keep(r);
      return r;
    },
    loginOtp: async (input: { challengeId: string; code: string; positionId?: string }) =>
      this.keep(await this.post<TokenResponse>('/auth/login/otp', input, { auth: false })),
    switchPosition: async (positionId: string) =>
      this.keep(await this.post<TokenResponse>('/auth/switch-position', { positionId })),
    logout: async () => {
      const t = await this.opts.store.get();
      try {
        await this.post<void>('/auth/logout', t ? { refreshToken: t.refreshToken } : {}, { auth: false });
      } finally {
        await this.opts.store.set(null);
      }
    },
    me: () => this.get<MeResponse>('/me'),
    demoPersonas: () => this.get<DemoPersona[]>('/auth/demo/personas', undefined, { auth: false }),
    demoLogin: async (positionId: string) =>
      this.keep(await this.post<TokenResponse>('/auth/demo/login', { positionId }, { auth: false })),
    setPin: (pin: string) => this.put<void>('/auth/pin', { pin }),
    verifyPin: (pin: string) => this.post<{ valid: boolean }>('/auth/pin/verify', { pin }),
  };

  /* -------------------------------- registry -------------------------------- */
  readonly registry: RegistryApi = registryApi(this);
  readonly strategy = strategyApi(this);
  readonly drills = drillApi(this);
  readonly handovers = handoverApi(this);
  readonly wearables = wearablesApi(this);

  /* -------------------------------- training -------------------------------- */
  readonly training: TrainingApi = trainingApi(this);
  readonly assessment: AssessmentApi = assessmentApi(this);
  readonly analytics: AnalyticsApi = analyticsApi(this);
  readonly insights: InsightsApi = insightsApi(this);
  readonly competitions: CompetitionApi = competitionApi(this);
  readonly alerts: AlertsApi = alertsApi(this);
  readonly notifications: NotificationsApi = notificationsApi(this);
  readonly talent: TalentApi = talentApi(this);
  readonly selections: SelectionsApi = selectionsApi(this);
  readonly trials: TrialsApi = trialsApi(this);
  readonly coaching: CoachingApi = coachingApi(this);
  readonly gamification: GamificationApi = gamificationApi(this);
  readonly dashboards: DashboardsApi = dashboardsApi(this);
  readonly narratives: NarrativesApi = narrativesApi(this);
  readonly video: VideoApi = videoApi(this);
  readonly match: MatchApi = matchApi(this);
  readonly portal: PortalApi = portalApi(this);
  readonly governance: GovernanceApi = governanceApi(this);
  readonly admin: AdminApi = adminApi(this);

  /* ------------------------------ offline sync ------------------------------ */
  readonly sync = {
    pull: (cursor?: string, limit?: number) => this.get<SyncPullResponse>('/sync/pull', { cursor, limit }),
    /** `sign` adds the device signature (mobile); the web PWA has no device key and sends none. */
    push: async (batch: SyncPushRecord[], sign?: (body: unknown) => string) => {
      const body = { batch };
      const headers: Record<string, string> = sign ? { [SYNC_SIGNATURE_HEADER]: sign(body) } : {};
      return (await this.post<SyncPushResponse>('/sync/push', body, { headers })).results;
    },
    /** Reference pack; `notModified` when the device's copy (by ETag) is current. */
    reference: async (
      etag?: string | null,
    ): Promise<
      { notModified: true } | { notModified: false; data: SyncReferencePack; etag: string | null }
    > => {
      const res = await this.exchange('GET', '/sync/reference', {
        headers: etag ? { 'if-none-match': etag } : {},
      });
      if (res.status === 304) return { notModified: true };
      const data = await this.parse<SyncReferencePack>(res);
      return { notModified: false, data, etag: res.headers.get('etag') };
    },
  };
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function isProblem(v: unknown): v is Problem {
  return typeof v === 'object' && v !== null && 'status' in v && 'title' in v;
}

export * from './registry';
export * from './training';
export * from './assessment';
export * from './analytics';
export * from './insights';
export * from './competition';
export * from './alerts';
export * from './talent';
export * from './coaching';
export * from './gamification';
export * from './dashboards';
export * from './media';
export * from './match';
export * from './governance';
