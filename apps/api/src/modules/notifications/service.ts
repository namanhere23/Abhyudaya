import { and, desc, eq, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { istToday, releaseAt, type NotificationPreferences, type QuietHours } from '@khel/core';
import { schema as s, type Db, type DbOrTx } from '@khel/db';
import { translate, type Lang } from '@khel/i18n';
import type { Adapters } from '../../adapters';
import { NotFoundError } from '../../lib/errors';
import type { ConfigService } from '../config/service';
import { FeatureFlags } from '../config/flags';

export type Channel = 'in_app' | 'push' | 'sms' | 'whatsapp';
type Params = Record<string, string | number>;
/** Parameters per language, so names and dates read right in Hindi too. */
export type ParamsFor = Params | ((lang: Lang) => Params);

export interface NotifyOptions {
  institutionId?: string | null;
  athleteId?: string | null;
  link?: string | null;
  /** Data for the app when a push is tapped. */
  data?: Record<string, string>;
  /** Channels allowed for this message; SMS and WhatsApp still need the user's preference. */
  channels?: readonly Channel[];
}

const EXTERNAL: readonly Channel[] = ['push', 'sms', 'whatsapp'];
const ALL: readonly Channel[] = ['in_app', 'push', 'sms', 'whatsapp'];
/** Preferences are stored one row per channel; the digest choice is the `digest` row. */
const PREF_KEYS = ['push', 'sms', 'whatsapp', 'digest'] as const;

/** The phone number in logs: enough to tell numbers apart, not enough to call. */
export const maskPhone = (p: string) => (p.length > 4 ? `${p.slice(0, 2)}******${p.slice(-2)}` : '****');

/**
 * In-app inbox, push, SMS and WhatsApp (FR-ALR-06). `notify` writes one row per channel inside the
 * caller's transaction; `dispatch` (the scheduler, or a test) hands external rows to the adapters once
 * they are due, so SMS and WhatsApp held for quiet hours go out at 07:00 IST.
 */
export class NotificationService {
  private readonly flags: FeatureFlags;

  constructor(
    private readonly db: Db,
    private readonly config: ConfigService,
    private readonly adapters: Required<Pick<Adapters, 'sms' | 'push' | 'whatsapp'>>,
  ) {
    this.flags = new FeatureFlags(db, config);
  }

  async preferences(userId: string, ex: DbOrTx = this.db): Promise<NotificationPreferences> {
    const defaults = await this.config.get<NotificationPreferences>('notifications.defaults', ex);
    const rows = await ex
      .select({ channel: s.notificationPreferences.channel, enabled: s.notificationPreferences.enabled })
      .from(s.notificationPreferences)
      .where(eq(s.notificationPreferences.userId, userId));
    const out = { ...defaults };
    for (const r of rows)
      if ((PREF_KEYS as readonly string[]).includes(r.channel))
        out[r.channel as keyof NotificationPreferences] = r.enabled;
    return out;
  }

  /** Saves preferences. Turning WhatsApp off records an opt-out for the phone; turning it on lifts it. */
  async setPreferences(
    userId: string,
    prefs: NotificationPreferences,
    ex: DbOrTx,
  ): Promise<NotificationPreferences> {
    for (const key of PREF_KEYS)
      await ex
        .insert(s.notificationPreferences)
        .values({ userId, channel: key, enabled: prefs[key] })
        .onConflictDoUpdate({
          target: [s.notificationPreferences.userId, s.notificationPreferences.channel],
          set: { enabled: prefs[key], updatedAt: new Date() },
        });
    const [user] = await ex.select({ phone: s.users.phone }).from(s.users).where(eq(s.users.id, userId));
    if (user?.phone) {
      const o = s.messagingOptOuts;
      if (prefs.whatsapp) await ex.delete(o).where(and(eq(o.phone, user.phone), eq(o.channel, 'whatsapp')));
      else if (!(await this.optedOut(user.phone, ex)))
        await ex.insert(o).values({ phone: user.phone, channel: 'whatsapp' });
    }
    return this.preferences(userId, ex);
  }

  private async optedOut(phone: string, ex: DbOrTx): Promise<boolean> {
    const o = s.messagingOptOuts;
    const rows = await ex
      .select({ id: o.id })
      .from(o)
      .where(and(eq(o.phone, phone), eq(o.channel, 'whatsapp')))
      .limit(1);
    return rows.length > 0;
  }

  /** Queues a message for a user in their language on every channel they accept. Returns the inbox row id. */
  async notify(
    userId: string,
    template: string,
    params: ParamsFor,
    opts: NotifyOptions,
    ex: DbOrTx,
    now = new Date(),
  ) {
    const [user] = await ex
      .select({ lang: s.users.preferredLang, phone: s.users.phone, active: s.users.isActive })
      .from(s.users)
      .where(eq(s.users.id, userId));
    if (!user?.active) return null;
    const lang: Lang = user.lang === 'hi' ? 'hi' : 'en';
    const p = typeof params === 'function' ? params(lang) : params;
    const title = translate(lang, `notify.${template}.title`, p);
    const body = translate(lang, `notify.${template}.body`, p);
    const allowed = opts.channels ?? ALL;
    const prefs = await this.preferences(userId, ex);
    const quiet = await this.config.get<QuietHours>('alerts.quiet_hours', ex);
    let institutionId = opts.institutionId ?? null;
    if (!institutionId && opts.athleteId) {
      const [athlete] = await ex
        .select({ institutionId: s.athletes.primaryInstitutionId })
        .from(s.athletes)
        .where(eq(s.athletes.id, opts.athleteId));
      institutionId = athlete?.institutionId ?? null;
    }

    const rows: (typeof s.notifications.$inferInsert)[] = [];
    const base = { userId, template, params: p, title, body, link: opts.link ?? null, institutionId };
    rows.push({ ...base, channel: 'in_app', status: 'sent', sentAt: now });
    if (allowed.includes('push') && prefs.push)
      rows.push({ ...base, channel: 'push', status: 'queued', scheduledFor: now });
    const wakes = (channel: 'sms' | 'whatsapp') => {
      const at = releaseAt(now, quiet);
      rows.push({ ...base, channel, status: at > now ? 'held' : 'queued', scheduledFor: at });
    };
    if (user.phone && allowed.includes('sms') && prefs.sms) wakes('sms');
    if (
      user.phone &&
      allowed.includes('whatsapp') &&
      prefs.whatsapp &&
      (await this.flags.enabled('whatsapp', institutionId, ex)) &&
      !(await this.optedOut(user.phone, ex))
    )
      wakes('whatsapp');
    const inserted = await ex
      .insert(s.notifications)
      .values(rows)
      .returning({ id: s.notifications.id, channel: s.notifications.channel });
    return inserted.find((r) => r.channel === 'in_app')!.id;
  }

  /**
   * One message to someone without an account (a guardian), sent now and logged in `message_log`. Channels
   * are tried in order until one succeeds; WhatsApp needs the feature switched on and no opt-out.
   */
  async sendDirect(
    phone: string,
    lang: Lang,
    template: string,
    params: Params,
    channels: readonly ('whatsapp' | 'sms')[],
    institutionId: string | null = null,
  ): Promise<{ channel: 'whatsapp' | 'sms' } | null> {
    const title = translate(lang, `notify.${template}.title`, params);
    const body = translate(lang, `notify.${template}.body`, params);
    const text = `${title}. ${body}`;
    const whatsappOn = await this.flags.enabled('whatsapp', institutionId);
    for (const channel of channels) {
      if (channel === 'whatsapp' && (!whatsappOn || (await this.optedOut(phone, this.db)))) continue;
      const adapter = channel === 'sms' ? this.adapters.sms : this.adapters.whatsapp;
      let error: string | null = null;
      let ref: string | null = null;
      try {
        if (channel === 'sms') await this.adapters.sms.send(phone, template, text);
        else
          ref = (
            await this.adapters.whatsapp.send({
              to: phone,
              template,
              lang,
              params: Object.values(params).map(String),
              text,
            })
          ).ref;
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
      await this.db.insert(s.messageLog).values({
        channel,
        recipient: maskPhone(phone),
        template,
        body: text,
        provider: adapter.name,
        providerRef: ref,
        status: error ? `failed:${error}` : 'sent',
      });
      if (!error) return { channel };
    }
    return null;
  }

  /** Sends due push, SMS and WhatsApp rows through the adapters and logs each delivery. */
  async dispatch(now = new Date(), limit = 200): Promise<{ sent: number; failed: number }> {
    const n = s.notifications;
    const due = await this.db
      .select({
        id: n.id,
        userId: n.userId,
        channel: n.channel,
        template: n.template,
        params: n.params,
        institutionId: n.institutionId,
        title: n.title,
        body: n.body,
        link: n.link,
        phone: s.users.phone,
        lang: s.users.preferredLang,
      })
      .from(n)
      .innerJoin(s.users, eq(s.users.id, n.userId))
      .where(
        and(
          inArray(n.channel, [...EXTERNAL] as Channel[]),
          inArray(n.status, ['queued', 'held']),
          lte(n.scheduledFor, now),
        ),
      )
      .orderBy(n.scheduledFor)
      .limit(limit);
    let sent = 0;
    let failed = 0;
    for (const m of due) {
      let error: string | null = null;
      let provider = '';
      let ref: string | null = null;
      try {
        if (m.channel === 'push') {
          provider = this.adapters.push.name;
          const devices = await this.db
            .select({ id: s.devices.id, token: s.devices.pushToken })
            .from(s.devices)
            .where(
              and(
                eq(s.devices.userId, m.userId),
                isNotNull(s.devices.pushToken),
                isNull(s.devices.revokedAt),
              ),
            );
          const tokens = devices.map((d) => d.token!);
          if (!tokens.length) error = 'no_device';
          else {
            const out = await this.adapters.push.send({
              tokens,
              title: m.title,
              body: m.body,
              data: m.link ? { link: m.link } : undefined,
            });
            const gone = out.filter((o) => o.unregister).map((o) => o.token);
            if (gone.length)
              await this.db
                .update(s.devices)
                .set({ pushToken: null })
                .where(inArray(s.devices.pushToken, gone));
            if (!out.some((o) => o.ok)) error = out[0]?.error ?? 'push_failed';
          }
        } else if (!m.phone) error = 'no_phone';
        else if (m.channel === 'sms') {
          provider = this.adapters.sms.name;
          await this.adapters.sms.send(m.phone, m.template, `${m.title}. ${m.body}`);
        } else {
          provider = this.adapters.whatsapp.name;
          // Opt-outs recorded after the message was queued still win.
          if (!(await this.flags.enabled('whatsapp', m.institutionId))) error = 'feature_disabled';
          else if (await this.optedOut(m.phone, this.db)) error = 'opted_out';
          else
            ref = (
              await this.adapters.whatsapp.send({
                to: m.phone,
                template: m.template,
                lang: m.lang === 'hi' ? 'hi' : 'en',
                params: Object.values(m.params).map(String),
                text: `${m.title}. ${m.body}`,
              })
            ).ref;
        }
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
      }
      await this.db.transaction(async (tx) => {
        await tx
          .update(n)
          .set(error ? { status: 'failed', error } : { status: 'sent', sentAt: now })
          .where(eq(n.id, m.id));
        if (provider)
          await tx.insert(s.messageLog).values({
            channel: m.channel,
            recipient: m.channel === 'push' ? m.userId : maskPhone(m.phone ?? ''),
            template: m.template,
            body: `${m.title}. ${m.body}`,
            provider,
            providerRef: ref,
            status: error ? `failed:${error}` : 'sent',
          });
      });
      if (error) failed++;
      else sent++;
    }
    return { sent, failed };
  }

  /** The daily digest of open cases, once a day after the configured hour (IST), to owners who want it. */
  async digest(now = new Date()): Promise<number> {
    const hour = await this.config.get<number>('alerts.digest_hour_ist');
    const ist = new Date(now.getTime() + 330 * 60_000).getUTCHours();
    if (ist < hour) return 0;
    const today = istToday(now);
    const c = s.cases;
    const owners = await this.db
      .select({
        userId: c.ownerUserId,
        count: sql<number>`count(*)::int`,
        overdue: sql<number>`count(*) filter (where ${c.deadlineAt} <= ${now})::int`,
        next: sql<string>`min(${c.deadlineAt})`,
      })
      .from(c)
      .where(
        and(
          isNotNull(c.ownerUserId),
          inArray(c.state, ['new', 'acknowledged', 'action_planned', 'follow_up_due']),
        ),
      )
      .groupBy(c.ownerUserId);
    let sent = 0;
    for (const o of owners) {
      const userId = o.userId!;
      if (!(await this.preferences(userId)).digest) continue;
      const n = s.notifications;
      const [already] = await this.db
        .select({ id: n.id })
        .from(n)
        .where(
          and(
            eq(n.userId, userId),
            eq(n.template, 'digest'),
            eq(n.channel, 'in_app'),
            sql`(${n.sentAt} at time zone 'Asia/Kolkata')::date = ${today}::date`,
          ),
        )
        .limit(1);
      if (already) continue;
      const deadline = istToday(new Date(o.next));
      await this.db.transaction((tx) =>
        this.notify(
          userId,
          'digest',
          { count: o.count, overdue: o.overdue, deadline: deadline.split('-').reverse().join('-') },
          { link: '/alerts', channels: ['in_app', 'push'] },
          tx,
          now,
        ),
      );
      sent++;
    }
    return sent;
  }

  async inbox(userId: string, q: { unread?: boolean; limit?: number }) {
    const n = s.notifications;
    const where = and(eq(n.userId, userId), eq(n.channel, 'in_app'), q.unread ? isNull(n.readAt) : undefined);
    const items = await this.db
      .select({
        id: n.id,
        template: n.template,
        title: n.title,
        body: n.body,
        link: n.link,
        createdAt: n.createdAt,
        readAt: n.readAt,
      })
      .from(n)
      .where(where)
      .orderBy(desc(n.createdAt))
      .limit(q.limit ?? 50);
    const [{ unread }] = (await this.db
      .select({ unread: sql<number>`count(*)::int` })
      .from(n)
      .where(and(eq(n.userId, userId), eq(n.channel, 'in_app'), isNull(n.readAt)))) as [{ unread: number }];
    return { items, unread };
  }

  async markRead(userId: string, id: string | null, now = new Date()): Promise<number> {
    const n = s.notifications;
    const rows = await this.db
      .update(n)
      .set({ readAt: now, status: 'read' })
      .where(
        and(eq(n.userId, userId), eq(n.channel, 'in_app'), isNull(n.readAt), id ? eq(n.id, id) : undefined),
      )
      .returning({ id: n.id });
    if (id && !rows.length) {
      const [exists] = await this.db
        .select({ id: n.id })
        .from(n)
        .where(and(eq(n.id, id), eq(n.userId, userId)));
      if (!exists) throw new NotFoundError('Notification');
    }
    return rows.length;
  }

  /** Stores the Expo push token of one of the user's own devices. */
  async setPushToken(userId: string, deviceId: string, token: string | null): Promise<void> {
    const rows = await this.db
      .update(s.devices)
      .set({ pushToken: token })
      .where(and(eq(s.devices.id, deviceId), eq(s.devices.userId, userId), isNull(s.devices.revokedAt)))
      .returning({ id: s.devices.id });
    if (!rows.length) throw new NotFoundError('Device');
  }
}
