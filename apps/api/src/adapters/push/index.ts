/** A push message to one or more device tokens of the same user. */
export interface PushMessage {
  tokens: string[];
  title: string;
  body: string;
  /** Opened by the app when the notification is tapped (e.g. a case id). */
  data?: Record<string, string>;
}

/** Per-token outcome; a failed token with `unregister` should be cleared from the device row. */
export interface PushOutcome {
  token: string;
  ok: boolean;
  error?: string;
  unregister?: boolean;
}

export interface PushAdapter {
  readonly name: string;
  send(message: PushMessage): Promise<PushOutcome[]>;
}

/** Development / test adapter: keeps messages in memory. */
export class MemoryPushAdapter implements PushAdapter {
  readonly name = 'memory';
  readonly sent: PushMessage[] = [];
  async send(message: PushMessage): Promise<PushOutcome[]> {
    this.sent.push(message);
    return message.tokens.map((token) => ({ token, ok: true }));
  }
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

interface ExpoTicket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

/** Expo push service: the mobile app registers an Expo push token on its device row. */
export class ExpoPushAdapter implements PushAdapter {
  readonly name = 'expo';
  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly accessToken = '',
  ) {}

  async send(message: PushMessage): Promise<PushOutcome[]> {
    if (!message.tokens.length) return [];
    const res = await this.fetchImpl(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
      },
      body: JSON.stringify(
        message.tokens.map((to) => ({
          to,
          title: message.title,
          body: message.body,
          data: message.data ?? {},
        })),
      ),
    });
    if (!res.ok) {
      const error = `expo push ${res.status}`;
      return message.tokens.map((token) => ({ token, ok: false, error }));
    }
    const { data } = (await res.json()) as { data: ExpoTicket[] };
    return message.tokens.map((token, i) => {
      const t = data[i];
      if (t?.status === 'ok') return { token, ok: true };
      const code = t?.details?.error ?? 'unknown';
      return { token, ok: false, error: t?.message ?? code, unregister: code === 'DeviceNotRegistered' };
    });
  }
}
