import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import { ApiError, type CaseSummary } from '@khel/api-client';
import type { Lang } from '@khel/i18n';
import { useApp } from '../state/AppContext';
import { BellOff, ChevronDown, ChevronUp, CircleCheck, CloudOff, RotateCw } from 'lucide-react-native';
import { Badge, Button, Card, Chip, EmptyState, Icon, Screen, SkeletonRows, T } from '../components/ui';
import { useTheme } from '../theme/ThemeProvider';
import { haptic } from '../lib/haptics';
import { radius } from '../theme/tokens';
import {
  actionsFor,
  codesFor,
  loadInbox,
  snoozeChoices,
  transitionFor,
  type InboxResult,
} from '../lib/cases';
import { displayName, fmtDate, fmtTime, todayIst } from '../lib/format';
import { space } from '../theme/tokens';

type Pending = { id: string; action: 'resolve' | 'dismiss' | 'snooze' } | null;

/**
 * The case inbox on the phone (P13): open cases, overdue first. Cases are worked online; without a network
 * the last loaded copy is shown read-only.
 */
export function AlertsScreen() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { client, store } = useApp();
  const [inbox, setInbox] = useState<InboxResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!store) return;
    setLoading(true);
    setError(null);
    try {
      setInbox(await loadInbox(client.alerts.cases, store));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [client, store]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const rows = inbox?.rows ?? [];
  return (
    <Screen>
      <View style={{ gap: space.md }}>
        {inbox?.offline && (
          <Notice icon={CloudOff}>
            {inbox.fetchedAt
              ? t('mobile.alerts.offline', {
                  time: `${fmtDate(inbox.fetchedAt)} ${fmtTime(inbox.fetchedAt, lang)}`,
                })
              : t('mobile.alerts.offlineNever')}
          </Notice>
        )}
        {message && (
          <Notice icon={CircleCheck} tone="good">
            {message}
          </Notice>
        )}
        {error && <T tone="danger">{error}</T>}
        {!inbox && loading ? <SkeletonRows count={3} /> : null}
        {inbox && !rows.length && !inbox.offline ? (
          <EmptyState icon={BellOff}>{t('mobile.alerts.empty')}</EmptyState>
        ) : (
          rows.map((c) => (
            <CaseCard
              key={c.id}
              c={c}
              expanded={open === c.id}
              readOnly={!!inbox?.offline}
              onToggle={() => setOpen(open === c.id ? null : c.id)}
              onDone={async (msg) => {
                setMessage(msg);
                setOpen(null);
                await refresh();
              }}
            />
          ))
        )}
        <Button
          variant="ghost"
          compact
          icon={RotateCw}
          label={t('mobile.alerts.refresh')}
          loading={loading}
          onPress={() => void refresh()}
          style={{ alignSelf: 'center' }}
        />
      </View>
    </Screen>
  );
}

/** A one-line notice with an icon: offline copies, confirmations. Announced when it appears. */
function Notice({ icon, tone, children }: { icon: typeof CloudOff; tone?: 'good'; children: string }) {
  const { c } = useTheme();
  const fg = tone === 'good' ? c.statusGood : c.inkMuted;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        gap: space.sm,
        alignItems: 'center',
        padding: space.md,
        borderRadius: radius.card,
        backgroundColor: tone === 'good' ? c.statusGoodSoft : c.surfaceSunken,
      }}
    >
      <Icon icon={icon} size={18} color={fg} />
      <T size="sm" style={{ flex: 1, color: fg }}>
        {children}
      </T>
    </View>
  );
}

function CaseCard({
  c,
  expanded,
  readOnly,
  onToggle,
  onDone,
}: {
  c: CaseSummary;
  expanded: boolean;
  readOnly: boolean;
  onToggle: () => void;
  onDone: (message: string) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { client, reference, setting } = useApp();
  const [pending, setPending] = useState<Pending>(null);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const subject = c.athleteName
    ? displayName({ nameEn: c.athleteName, nameHi: c.athleteNameHi }, lang)
    : displayName({ nameEn: c.institutionName ?? '—', nameHi: c.institutionNameHi }, lang);
  const typeName = lang === 'hi' && c.typeNameHi ? c.typeNameHi : (c.typeName ?? c.type);
  const maxDays = Number(setting<number>('alerts.max_snooze_days') ?? 0);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      haptic.success();
      setPending(null);
      setCode(null);
      await onDone(t('mobile.alerts.saved'));
    } catch (e) {
      if (e instanceof ApiError && e.status === 412) await onDone(t('mobile.alerts.conflict'));
      else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const confirm = () => {
    if (!pending || !code) return;
    if (pending.action === 'snooze') {
      const [until, reasonCode] = code.split('|');
      return run(() =>
        client.alerts.cases.snooze(c.id, { until: until!, reasonCode: reasonCode!, version: c.version }),
      );
    }
    return run(() =>
      client.alerts.cases.transition(c.id, transitionFor(c, pending.action as 'resolve' | 'dismiss', code)),
    );
  };

  const category =
    pending?.action === 'resolve'
      ? 'case_outcome'
      : pending?.action === 'dismiss'
        ? 'dismiss_reason'
        : 'snooze_reason';
  const [snoozeDate, setSnoozeDate] = useState<string | null>(null);
  const { c: col } = useTheme();
  return (
    <Card style={{ paddingLeft: space.lg + 4 }}>
      {/* Severity edge: red when overdue, Chakra otherwise; the badge says the same in words. */}
      <View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: 4,
          backgroundColor: c.overdue ? col.danger : col.action,
        }}
      />
      <View style={{ gap: space.xs }}>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            gap: space.sm,
            alignItems: 'flex-start',
          }}
        >
          <View style={{ flex: 1 }}>
            <T weight="700">{subject}</T>
            <T size="sm" tone="muted">
              {typeName}
            </T>
          </View>
          {c.overdue ? (
            <Badge tone="critical" label={t('mobile.alerts.overdue')} />
          ) : (
            <Badge label={t(`alerts.state.${c.state}`)} />
          )}
        </View>
        <T size="sm" tone="subtle">
          {t('mobile.alerts.due', { date: fmtDate(c.deadlineAt) })}
        </T>
        <Button
          variant="ghost"
          compact
          icon={expanded ? ChevronUp : ChevronDown}
          label={expanded ? t('common.close') : t('alerts.why')}
          onPress={onToggle}
          style={{ alignSelf: 'flex-start', marginLeft: -space.md }}
        />
        {expanded && (
          <View style={{ gap: space.sm }}>
            <T>{lang === 'hi' ? c.reasonHi : c.reasonEn}</T>
            {!readOnly && !pending && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {actionsFor(c).map((a) =>
                  a === 'acknowledge' ? (
                    <Button
                      key={a}
                      label={t('mobile.alerts.acknowledge')}
                      loading={busy}
                      onPress={() =>
                        void run(() => client.alerts.cases.transition(c.id, transitionFor(c, 'acknowledge')))
                      }
                    />
                  ) : (
                    <Button
                      key={a}
                      variant="secondary"
                      label={t(`mobile.alerts.${a}`)}
                      onPress={() => {
                        setPending({ id: c.id, action: a });
                        setCode(null);
                        setSnoozeDate(null);
                      }}
                    />
                  ),
                )}
              </View>
            )}
            {pending && (
              <View style={{ gap: space.sm }}>
                {pending.action === 'snooze' && (
                  <>
                    <T size="sm" weight="700">
                      {t('mobile.alerts.snoozeFor')}
                    </T>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                      {snoozeChoices(todayIst(), maxDays).map((s) => (
                        <Chip
                          key={s.days}
                          label={t('mobile.alerts.snoozeDays', { count: s.days })}
                          selected={snoozeDate === s.until}
                          onPress={() => {
                            setSnoozeDate(s.until);
                            setCode(null);
                          }}
                        />
                      ))}
                    </View>
                  </>
                )}
                <T size="sm" weight="700">
                  {pending.action === 'resolve'
                    ? t('mobile.alerts.chooseOutcome')
                    : t('mobile.alerts.chooseReason')}
                </T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {codesFor(reference, category).map((r) => {
                    const value = pending.action === 'snooze' ? `${snoozeDate ?? ''}|${r.code}` : r.code;
                    return (
                      <Chip
                        key={r.code}
                        label={lang === 'hi' ? r.labelHi : r.labelEn}
                        selected={code === value}
                        onPress={() => setCode(value)}
                      />
                    );
                  })}
                </View>
                {pending.action === 'resolve' && (
                  <T size="sm" tone="subtle">
                    {t('mobile.alerts.recoveredOnWeb')}
                  </T>
                )}
                {error && <T tone="danger">{error}</T>}
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <Button
                    label={t('mobile.alerts.confirm')}
                    loading={busy}
                    disabled={!code || (pending.action === 'snooze' && (!snoozeDate || code.startsWith('|')))}
                    onPress={() => void confirm()}
                  />
                  <Button
                    variant="ghost"
                    label={t('mobile.alerts.cancel')}
                    onPress={() => setPending(null)}
                  />
                </View>
              </View>
            )}
          </View>
        )}
      </View>
    </Card>
  );
}
