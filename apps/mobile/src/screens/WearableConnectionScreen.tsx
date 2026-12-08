import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NetworkError } from '@khel/api-client';
import { formatDateIST, istToday, type WearableMetric, type WearableTimeline } from '@khel/core';
import { useApp } from '../state/AppContext';
import { Screen, T, Button, SwitchRow } from '../components/ui';
import { readAndroidDays } from '../lib/health-connect';
import { discardTracker, queueTracker, flushTracker } from '../sync/wearable-outbox';

export function WearableConnectionScreen() {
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
  const refresh = useCallback(async () => {
    const [member] = await client.wearables.members();
    setId(member?.id);
    if (!member?.connected) {
      setReport(undefined);
      return;
    }
    const r = await client.wearables.timeline(member.id, istToday());
    setReport(r);
    if (r.source === 'healthConnect') {
      setSteps(r.metrics.includes('steps'));
      setHeart(r.metrics.includes('restingHr'));
      setSleep(r.metrics.includes('sleepMinutes'));
      setCoach(r.coach);
    }
  }, [client]);
  useEffect(() => {
    void refresh().catch(() => setMessage(t('wearable.error')));
  }, [refresh, t]);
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
      {(!report || report.source === 'healthConnect') && (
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
      {report && id && (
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
