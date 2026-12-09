import { PersonalPattern } from './PersonalPattern';
import { TrackerHistory } from './TrackerHistory';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateTimeIST, formatDateIST, sessionLoad, type WearableTimeline } from '@khel/core';
export function TrackerReport({ report }: { report: WearableTimeline }) {
  const { t, i18n } = useTranslation(),
    L = (k: string) => t('wearable.' + k);
  const [minutes, setMinutes] = useState(''),
    [effort, setEffort] = useState('');
  const [alternative, setAlternative] = useState(''),
    [alternateEffort, setAlternateEffort] = useState('');
  const n = (x: number) =>
    x.toLocaleString(i18n.language === 'hi' ? 'hi-IN' : 'en-IN', { maximumFractionDigits: 1 });
  const primary = report.evidence.find((e) => e.delta !== null);
  const duration = Number(minutes),
    rpe = Number(effort);
  const valid = minutes !== '' && effort !== '' && duration > 0 && duration <= 1440 && rpe >= 0 && rpe <= 10;
  return (
    <article className="grid gap-4">
      <header>
        <strong>{L(report.source)}</strong> · {formatDateIST(report.date)}
        {primary && (
          <p>
            {t('wearable.finding', {
              metric: L(primary.metric),
              current: n(primary.current!),
              baseline: n(primary.baseline!),
              days: primary.days,
            })}
          </p>
        )}
        <p>{L('context')}</p>
      </header>
      <PersonalPattern report={report} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {report.evidence.map((row) => (
          <section key={row.metric} className="rounded-xl border bg-surface p-4">
            <h2 className="font-semibold">{L(row.metric)}</h2>
            <p className="my-2 text-2xl font-bold">{row.current === null ? L('missing') : n(row.current)}</p>
            <dl>
              <dt>{L('baseline')}</dt>
              <dd>{row.baseline === null ? L('insufficient') : n(row.baseline)}</dd>
              <dt>{L('change')}</dt>
              <dd>{row.delta === null ? '—' : (row.delta > 0 ? '+' : '') + n(row.delta)}</dd>
              <dt>{L('coverage')}</dt>
              <dd>
                {row.days} / {row.window}
              </dd>
            </dl>
          </section>
        ))}
      </div>
      <TrackerHistory report={report} />
      <details>
        <summary>{L('history')}</summary>
        <div className="overflow-x-auto">
          <table className="w-full text-start">
            <thead>
              <tr>
                <th>{L('date')}</th>
                <th>{L('metric')}</th>
                <th>{L('current')}</th>
                <th>{L('revision')}</th>
                <th>{L('received')}</th>
              </tr>
            </thead>
            <tbody>
              {[...report.points].reverse().map((p) => (
                <tr key={p.date + p.metric}>
                  <td>{formatDateIST(p.date)}</td>
                  <td>{L(p.metric)}</td>
                  <td>{p.value === null ? '—' : n(p.value)}</td>
                  <td>{p.revision}</td>
                  <td>{formatDateTimeIST(p.receivedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <section className="grid gap-3 rounded-xl border p-4">
        <h2 className="font-semibold">{L('scenario')}</h2>
        <label>
          {L('minutes')}{' '}
          <input
            type="number"
            min="1"
            max="1440"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
        <label>
          {L('effort')}{' '}
          <input type="number" min="0" max="10" value={effort} onChange={(e) => setEffort(e.target.value)} />
        </label>
        <output>
          {L('load')} · {valid ? n(sessionLoad(rpe, duration)) + ' AU' : '—'}
        </output>
        <details>
          <summary>{L('compare')}</summary>
          <fieldset className="grid gap-2">
            <legend>{L('after')}</legend>
            <label>
              {L('minutes')}{' '}
              <input
                type="number"
                min="1"
                max="1440"
                value={alternative}
                onChange={(e) => setAlternative(e.target.value)}
              />
            </label>
            <label>
              {L('effort')}{' '}
              <input
                type="number"
                min="0"
                max="10"
                value={alternateEffort}
                onChange={(e) => setAlternateEffort(e.target.value)}
              />
            </label>
          </fieldset>
          {valid &&
            Number(alternative) > 0 &&
            Number(alternative) <= 1440 &&
            alternateEffort !== '' &&
            Number(alternateEffort) >= 0 &&
            Number(alternateEffort) <= 10 && (
              <p>
                {L('after')} · {n(sessionLoad(Number(alternateEffort), Number(alternative)))} AU ·{' '}
                {L('difference')} ·{' '}
                {n(sessionLoad(Number(alternateEffort), Number(alternative)) - sessionLoad(rpe, duration))} AU
              </p>
            )}
        </details>
      </section>
    </article>
  );
}
