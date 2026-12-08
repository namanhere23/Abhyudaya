import { Platform, TurboModuleRegistry } from 'react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NetworkError } from '@khel/api-client';
import { formatDateIST, istToday, type WearableMetric, type WearableTimeline } from '@khel/core';
import { useApp } from '../state/AppContext';
import { Screen, T, Button, SwitchRow } from '../components/ui';
import { readAndroidDays } from '../lib/health-connect';
import { discardTracker, queueTracker, flushTracker } from '../sync/wearable-outbox';

export function WearableConnectionScreen({ athleteId }: { athleteId: string }) {
  const { client, session, store } = useApp(),
    { t } = useTranslation(),
    L = (k: string) => t('wearable.' + k);
  const [agree, setAgree] = useState(false),
    [coach, setCoach] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const [steps, setSteps] = useState(true),
    [heart, setHeart] = useState(false),
    [sleep, setSleep] = useState(false);
  const [report, setReport] = useState<WearableTimeline>(),
    [confirm, setConfirm] = useState(false);
  const [id, setId] = useState<string>();
  const request = useRef<symbol | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    const generation = Symbol();
    request.current = generation;
    try {
      const [member] = await client.wearables.members(athleteId);
      if (generation !== request.current) return;
      setId(member?.id);
      if (!member?.connected) {
        setReport(undefined);
        return;
      }
      const r = await client.wearables.timeline(member.id, member.latestDate || istToday());
      if (generation !== request.current) return;
      setReport(r);
      if (r.source === 'healthConnect') {
        setSteps(r.metrics.includes('steps'));
        setHeart(r.metrics.includes('restingHr'));
        setSleep(r.metrics.includes('sleepMinutes'));
        setCoach(r.coach);
      }
    } catch (error) {
      if (generation === request.current) {
        setReport(undefined);
        setId(undefined);
        setMessage(t('wearable.error'));
      }
      throw error;
    } finally {
      if (generation === request.current) setLoading(false);
    }
  }, [client, athleteId, t]);
  useEffect(() => {
    const update = () => void refresh().catch(() => undefined);
    update();
    const timer = session?.role === 'coach' ? setInterval(update, 15000) : undefined;
    return () => {
      request.current = null;
      clearInterval(timer);
    };
  }, [refresh, session?.role]);
  async function sync() {
    setBusy(true);
    try {
      if (!id || !store || !session?.deviceId || !session.deviceSecret || session.role !== 'athlete')
        throw Error();
      const metrics: WearableMetric[] = [
        ...(steps ? ['steps' as const] : []),
        ...(heart ? ['restingHr' as const] : []),
        ...(sleep ? ['sleepMinutes' as const] : []),
      ];
      if (report && report.source !== 'healthConnect') throw Error();
      const connectionId =
        report?.connectionId ??
        (
          await client.wearables.grant(id, {
            source: 'healthConnect',
            notice: 'wearables-v1',
            metrics,
            coach,
            regional: false,
          })
        ).id;
      const body = { connectionId, ...(await readAndroidDays(report?.metrics ?? metrics)) };
      await queueTracker(store, session, body);
      try {
        const r = await flushTracker(store, session, client);
        setMessage(r ? L('accepted') + ' · ' + r.accepted : L('checkPermissions'));
      } catch (error) {
        if (error instanceof NetworkError) setMessage(L('queued'));
        else throw error;
      }
      await refresh().catch(() => undefined);
    } catch {
      setMessage(L('error'));
      await refresh().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }
  async function erase() {
    if (!id) return;
    setBusy(true);
    try {
      if (store && session?.deviceSecret && session.deviceId) await discardTracker(store, session);
      await client.wearables.erase(id);
      setConfirm(false);
      setAgree(false);
      await refresh();
      setMessage(L('disconnected'));
    } catch {
      setMessage(L('error'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <T>{L('title')}</T>
      {report && (
        <>
          <T>
            {L(report.source)} · {formatDateIST(report.date)}
          </T>
          {report.evidence.map((e) => (
            <T key={e.metric}>
              {L(e.metric)} · {e.current ?? L('missing')} · {L('baseline')} {e.baseline ?? L('insufficient')}{' '}
              · {e.days}/{e.window}
            </T>
          ))}
        </>
      )}
      {loading && <T>{L('loading')}</T>}
      {!loading && !report && !id && !message && <T>{L('unavailable')}</T>}
      {report?.sleepWeek && (
        <T>
          {t(
            'wearable.' +
              (report.sleepWeek.minutes > 0
                ? 'weekMore'
                : report.sleepWeek.minutes < 0
                  ? 'weekLess'
                  : 'weekLevel'),
            { minutes: Math.abs(report.sleepWeek.minutes), days: report.sleepWeek.days },
          )}
        </T>
      )}
      {report?.sleepPulse && (
        <T>
          {t('wearable.mobilePattern', {
            minutes: report.sleepPulse.boundary,
            short: report.sleepPulse.shorter.bpm,
            long: report.sleepPulse.longer.bpm,
            n: report.sleepPulse.shorter.days + report.sleepPulse.longer.days,
          })}
        </T>
      )}
      {report?.sleepPulse?.dailyChange && (
        <T>{t('wearable.dailyPulseChange', report.sleepPulse.dailyChange)}</T>
      )}
      {session?.role === 'athlete' && report && id && (
        <SwitchRow
          label={L('coach')}
          value={report.coach}
          onChange={async (value) => {
            try {
              await client.wearables.share(id, { coach: value, regional: report.regional });
              await refresh();
            } catch {
              setMessage(L('error'));
            }
          }}
        />
      )}
      {session?.role === 'athlete' &&
        id &&
        Platform.OS === 'android' &&
        Number(Platform.Version) >= 28 &&
        !!TurboModuleRegistry.get('HealthConnect') &&
        (!report || report.source === 'healthConnect') && (
          <>
            {!report && (
              <>
                <SwitchRow label={L('steps')} value={steps} onChange={setSteps} />
                <SwitchRow label={L('restingHr')} value={heart} onChange={setHeart} />
                <SwitchRow label={L('sleepMinutes')} value={sleep} onChange={setSleep} />
                <SwitchRow label={L('coach')} value={coach} onChange={setCoach} />
              </>
            )}
            <SwitchRow label={L('notice')} value={agree} onChange={setAgree} />
            <Button
              label={L('sync')}
              disabled={busy || !id || !agree || (!steps && !heart && !sleep)}
              onPress={() => void sync()}
            />
          </>
        )}
      {session?.role === 'athlete' && report && id && (
        <Button
          label={L(confirm ? 'confirm' : 'erase')}
          disabled={busy}
          onPress={() => (confirm ? void erase() : setConfirm(true))}
        />
      )}
      {confirm && <Button label={L('cancel')} onPress={() => setConfirm(false)} />}
      <T>{message}</T>
    </Screen>
  );
}
