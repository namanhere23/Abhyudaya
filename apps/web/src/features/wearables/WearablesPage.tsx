import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { istToday, wearableMetrics, wearableBatch, type WearableMetric } from '@khel/core';
import { useSession } from '../../lib/session';
import { Button } from '../../components/ui/Button';
import { GoogleConnection } from './GoogleConnection';
import { SleepComparison } from './SleepComparison';
import { SharingControls } from './SharingControls';
import { TrainingContext } from './TrainingContext';
import { TrackerReport } from './TrackerReport';
export default function WearablesPage({ athleteId }: { athleteId?: string } = {}) {
  const { me } = useSession();
  return <Workspace key={[me?.position.id, me?.user.id, athleteId].join('/')} athleteId={athleteId} />;
}
function Workspace({ athleteId }: { athleteId?: string }) {
  const { me, client, can } = useSession(),
    { t } = useTranslation(),
    L = (k: string) => t('wearable.' + k);
  const qc = useQueryClient(),
    key = ['wearables', me?.user.id, me?.position.id],
    api = client.wearables;
  const individual = !!can('wearables.view'),
    self = !!can('wearables.self');
  const [selected, select] = useState(''),
    [chosenDate, setDate] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [message, setMessage] = useState('');
  const [agree, setAgree] = useState(false),
    [coach, setCoach] = useState(false),
    [regional, setRegional] = useState(false),
    [confirm, setConfirm] = useState(false);
  const [metrics, setMetrics] = useState<WearableMetric[]>(['restingHr', 'sleepMinutes', 'steps']);
  const [choice, setSource] = useState<'file' | 'googleHealth'>('file');
  const providers = useQuery({
    queryKey: [...key, 'providers'],
    queryFn: api.providers,
    enabled: self && !me?.demo,
  });
  const source = providers.data?.file === false && providers.data.google ? 'googleHealth' : choice;
  const allowedMetrics = metrics.filter(
    (m) => source !== 'googleHealth' || m === 'restingHr' || m === 'rmssd',
  );
  const own = useQuery({ queryKey: [...key, 'own'], queryFn: api.own, enabled: self, retry: false });
  const members = useQuery({
    queryKey: [...key, 'members', athleteId],
    queryFn: () => api.members(athleteId),
    staleTime: 0,
    refetchInterval: !self ? 15000 : false,
    enabled: individual,
    retry: false,
  });
  const person = members.isSuccess
    ? (members.data.find((x) => x.id === (athleteId ?? selected)) ??
      (athleteId ? undefined : members.data[0]))
    : undefined;
  const date = chosenDate || (me?.demo && person?.latestDate) || istToday();
  const eraseId = person
    ? own.data?.find((c) => c.athleteId === person.id)?.athleteId
    : athleteId
      ? own.data?.find((c) => c.athleteId === athleteId)?.athleteId
      : own.data?.[0]?.athleteId;
  const cohort = useQuery({
    queryKey: [...key, 'cohort'],
    queryFn: api.cohort,
    enabled: !individual,
    retry: false,
  });
  const report = useQuery({
    queryKey: [...key, person?.id, date],
    queryFn: () => api.timeline(person!.id, date),
    enabled: !!person?.connected && !!date,
    retry: false,
    gcTime: 0,
  });
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(false);
    setMessage('');
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: key });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  function simulate(stage: 'baseline' | 'correction') {
    void act(async () => {
      const r = await api.demo(stage);
      select(r.athleteId);
      setDate(r.date);
      setMessage(L('accepted') + ' · ' + r.accepted);
    });
  }
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5">
      <header>
        <h1 className="text-3xl font-bold">{L('title')}</h1>
        <p>{L('intro')}</p>
      </header>
      {(error || members.isError || report.isError || cohort.isError) && <p role="alert">{L('error')}</p>}
      {message && <p role="status">{message}</p>}
      {!individual && (
        <section>
          <h2>{L('cohort')}</h2>
          <p>{cohort.isPending ? L('loading') : (cohort.data?.participants ?? L('suppressed'))}</p>
          {cohort.data?.participants != null && (
            <dl>
              <dt>{L('cohortCurrent')}</dt>
              <dd>{cohort.data.current ?? L('suppressed')}</dd>
              <dt>{L('cohortAnalysis')}</dt>
              <dd>{cohort.data.analyzable ?? L('suppressed')}</dd>
            </dl>
          )}
        </section>
      )}
      {!athleteId && individual && me?.demo && (
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => simulate('baseline')}>
            {L('demo')}
          </Button>
          <Button disabled={busy || !person?.connected} onClick={() => simulate('correction')}>
            {L('correction')}
          </Button>
        </div>
      )}
      {individual && members.isPending && <p>{L('loading')}</p>}
      {individual && members.isSuccess && !person && <p>{L(athleteId ? 'unavailable' : 'empty')}</p>}
      {person && (
        <>
          <div className="flex flex-wrap gap-4">
            {!athleteId && !self && (
              <label>
                {L('athlete')}{' '}
                <select
                  value={person.id}
                  onChange={(e) => {
                    select(e.target.value);
                    setConfirm(false);
                  }}
                >
                  {members.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {L('date')}{' '}
              <input type="date" value={date} max={istToday()} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>
          {self &&
            !person.connected &&
            !me?.demo &&
            providers.isSuccess &&
            !providers.data.file &&
            !providers.data.google && <p>{L('otherSource')}</p>}
          {self && !person.connected && (me?.demo || providers.data?.file || providers.data?.google) && (
            <fieldset className="grid gap-3 rounded-xl border p-4">
              <legend>{L('grant')}</legend>
              {providers.data?.google && (
                <label>
                  {L('sourceChoice')}{' '}
                  <select
                    value={source}
                    onChange={(e) => {
                      const google = e.target.value === 'googleHealth';
                      setSource(google ? 'googleHealth' : 'file');
                      setMetrics(google ? ['restingHr', 'rmssd'] : ['restingHr', 'sleepMinutes', 'steps']);
                      setAgree(false);
                      setRegional(false);
                    }}
                  >
                    {providers.data.file && <option value="file">{L('file')}</option>}
                    <option value="googleHealth">{L('googleHealth')}</option>
                  </select>
                </label>
              )}
              {wearableMetrics
                .filter((m) => source !== 'googleHealth' || m === 'restingHr' || m === 'rmssd')
                .map((m) => (
                  <label key={m}>
                    <input
                      type="checkbox"
                      checked={metrics.includes(m)}
                      onChange={(e) =>
                        setMetrics(e.target.checked ? [...metrics, m] : metrics.filter((x) => x !== m))
                      }
                    />{' '}
                    {L(m)}
                  </label>
                ))}
              <label>
                <input type="checkbox" checked={coach} onChange={(e) => setCoach(e.target.checked)} />{' '}
                {L('coach')}
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={source === 'googleHealth'}
                  checked={regional}
                  onChange={(e) => setRegional(e.target.checked)}
                />{' '}
                {L('regional')}
              </label>
              <label>
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />{' '}
                {L('notice')}
              </label>
              <Button
                disabled={busy || !agree || !allowedMetrics.length}
                onClick={() =>
                  void act(async () => {
                    await api.grant(person.id, {
                      source: me?.demo ? 'simulated' : source,
                      notice: 'wearables-v1',
                      metrics: allowedMetrics,
                      coach,
                      regional,
                    });
                    if (me?.demo) await api.demo('baseline');
                    setAgree(false);
                  })
                }
              >
                {L('grant')}
              </Button>
            </fieldset>
          )}
          {person.connected && report.isSuccess && (
            <>
              <TrackerReport report={report.data} />
              {self && <SharingControls report={report.data} id={person.id} />}
              <TrainingContext id={person.id} date={date} />
              {report.data.metrics.includes('sleepMinutes') && <SleepComparison id={person.id} date={date} />}
              {self && report.data.source === 'googleHealth' && (
                <GoogleConnection key={report.data.connectionId} id={report.data.connectionId} />
              )}
              {self && report.data.source === 'file' && (
                <label>
                  {L('import')}{' '}
                  <input
                    type="file"
                    accept=".json,application/json"
                    disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file)
                        void act(async () => {
                          if (file.size > 262144) throw Error();
                          const batch = wearableBatch.parse(JSON.parse(await file.text()));
                          const r = await api.import(report.data.connectionId, batch.readings);
                          setMessage(L('accepted') + ' · ' + r.accepted);
                          setDate(
                            batch.readings
                              .map((p) => p.date)
                              .sort()
                              .at(-1)!,
                          );
                        });
                    }}
                  />
                </label>
              )}
            </>
          )}
        </>
      )}
      {self && eraseId && (
        <div>
          <Button
            disabled={busy}
            onClick={() =>
              confirm
                ? void act(async () => {
                    const erased = await api.erase(eraseId);
                    if (!erased.providerRevoked) setMessage(L('revokeGoogle'));
                    qc.removeQueries({ queryKey: [...key, eraseId] });
                    setConfirm(false);
                  })
                : setConfirm(true)
            }
          >
            {L(confirm ? 'confirm' : 'erase')}
          </Button>
          {confirm && <Button onClick={() => setConfirm(false)}>{L('cancel')}</Button>}
        </div>
      )}
    </div>
  );
}
