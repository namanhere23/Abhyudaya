import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  istToday,
  canonicalJson,
  strategyIntent,
  strategyObjective,
  type StrategyObjective,
  type AwardCategory,
} from '@khel/core';
import type { StrategyAnalysis, StrategyRevision } from '@khel/api-client';
import { useSession } from '../../lib/session';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../registry/shared';
import { ReviewPanel } from './ReviewPanel';
import { SavedRuns } from './SavedRuns';
import { ErrorState } from '../../components/ui/states';

const blank: AwardCategory = {
  eventId: '',
  ageCategory: '',
  sex: 'F',
  entryLimit: 0,
  awards: 0,
  reference: null,
  source: '',
  bornFrom: '',
  bornThrough: '',
};
const initial: StrategyObjective = {
  competitionId: '',
  target: 1,
  preparationSlots: 0,
  programComplete: false,
  categories: [blank],
};
const control = 'rounded border border-line bg-surface p-2';
const panel = 'grid gap-4 rounded-lg border border-line bg-surface p-4';
export default function PlanningPage() {
  const { me } = useSession();
  return <Workspace key={me?.position.id} />;
}
function ScenarioComparison({
  baseline,
  current,
}: {
  baseline: StrategyAnalysis;
  current: StrategyAnalysis;
}) {
  const { t } = useTranslation(),
    L = (k: string) => t('strategy.' + k);
  const assignments = (a: StrategyAnalysis) =>
    new Map(
      a.report.categories.flatMap((c) =>
        c.rows.filter((r) => r.allocated).map((r) => [r.resultId, r.subject] as const),
      ),
    );
  const before = assignments(baseline),
    after = assignments(current);
  const delta = (a: Map<string, string>, b: Map<string, string>) =>
    [...a]
      .filter(([id]) => !b.has(id))
      .map(([, subject]) => subject)
      .join(', ') || '—';
  return (
    <section aria-live="polite">
      <p>
        {L('comparison')}: {baseline.report.allocated} → {current.report.allocated}
      </p>
      <p>
        {L('displaced')} · {delta(before, after)}
      </p>
      <p>
        {L('added')} · {delta(after, before)}
      </p>
    </section>
  );
}
function Workspace() {
  const { client, me } = useSession(),
    { t, i18n } = useTranslation(),
    qc = useQueryClient();
  const label = (k: string) => t('strategy.' + k);
  const [o, set] = useState<StrategyObjective>(initial),
    [parent, setParent] = useState<string>(),
    [name, setName] = useState('');
  const [turn, setTurn] = useState(''),
    [message, info] = useState(''),
    [focus, setFocus] = useState<'target' | 'resources' | 'evidence'>('target');
  const [baseline, pin] = useState<StrategyAnalysis>(),
    [shown, show] = useState<StrategyAnalysis>();
  const qkey = ['strategy', me?.position.id];
  const saved = useQuery({ queryKey: [...qkey, 'revisions'], queryFn: () => client.strategy.list() });
  const meets = useQuery({
    queryKey: [...qkey, 'calendar'],
    queryFn: () => client.competitions.list({ status: 'approved', from: istToday() }),
  });
  const meet = meets.data?.find((m) => m.id === o.competitionId);
  const events = useQuery({
    queryKey: [...qkey, 'events', meet?.sportId],
    enabled: !!meet,
    queryFn: () => client.competitions.events(meet!.sportId),
  });
  const analyse = useMutation({
    mutationFn: (useMeta: boolean) => client.strategy.analyse(o, focus, useMeta),
    onSuccess: (r) => {
      show(r);
      info('');
    },
  });
  const save = useMutation({
    mutationFn: () => client.strategy.save(o, name, parent),
    onSuccess: (r) => {
      setParent(r.id);
      info('saved');
      void qc.invalidateQueries({ queryKey: [...qkey, 'revisions'] });
    },
  });
  const restore = useMutation({
    mutationFn: (id: string) => client.strategy.baseline(id),
    onSuccess: (r) => {
      pin(r);
      show(r);
    },
  });
  const busy = analyse.isPending || save.isPending || restore.isPending;
  const update = (next: StrategyObjective) => {
    set(next);
    show(undefined);
    info('');
  };
  const edit = (i: number, v: Partial<AwardCategory>) =>
    update({ ...o, categories: o.categories.map((c, n) => (i === n ? { ...c, ...v } : c)) });
  const load = (r: StrategyRevision) => {
    update(r.objective);
    setName(r.label);
    setParent(r.id);
    pin(undefined);
  };
  const input = (
    title: string,
    value: string | number,
    type: string,
    change: (v: string) => void,
    min?: number,
  ) => (
    <label className="grid gap-1 text-sm">
      {label(title)}
      <input
        className={control}
        type={type}
        value={value}
        min={min}
        step={type === 'number' ? 'any' : undefined}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
  const selection = (
    title: string,
    value: string,
    options: { id: string; name: string }[],
    change: (v: string) => void,
  ) => (
    <label className="grid gap-1 text-sm">
      {label(title)}
      <select className={control} value={value} onChange={(e) => change(e.target.value)}>
        <option value="">{label('choose')}</option>
        {options.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
  const resources = useQuery({
    queryKey: [...qkey, 'resources', meet?.sportId],
    enabled: !!meet,
    queryFn: () => client.strategy.resources(meet!.sportId),
  });
  const valid = strategyObjective.safeParse(o).success;
  const applyTurn = () => {
    const intent = strategyIntent(turn);
    if (!intent) {
      info('clarify');
      return;
    }
    let categories = o.categories;
    if (intent.campChange !== undefined) {
      const index =
        intent.category !== undefined
          ? intent.category - 1
          : categories.filter((c) => c.camp).length === 1
            ? categories.findIndex((c) => c.camp)
            : -1;
      if (!categories[index]?.camp) {
        info('chooseCamp');
        return;
      }
      categories = categories.map((c, i) =>
        i === index ? { ...c, camp: { ...c.camp!, closed: intent.campChange! } } : c,
      );
    }
    setFocus(intent.focus);
    update({
      ...o,
      categories,
      target: intent.target ?? o.target,
      preparationSlots: intent.slots ?? o.preparationSlots,
    });
    info('preview');
  };
  if (saved.isError) return <ErrorState error={saved.error} onRetry={() => void saved.refetch()} />;
  return (
    <main className="grid gap-5">
      <PageHeader title={label('title')} intro={label('intro')} />
      <fieldset disabled={busy} className="grid gap-5">
        <section className={panel}>
          {selection(
            'revisions',
            parent ?? '',
            (saved.data ?? []).map((r) => ({ id: r.id, name: r.label + ' · ' + r.revision })),
            (id) => {
              const r = saved.data?.find((r) => r.id === id);
              if (r) load(r);
              else {
                setParent(undefined);
                setName('');
              }
            },
          )}
          {saved.data?.some(
            (r) => r.id === parent && r.hasBaseline && canonicalJson(r.objective) === canonicalJson(o),
          ) && (
            <Button variant="secondary" onClick={() => restore.mutate(parent!)}>
              {label('openBaseline')}
            </Button>
          )}
          {restore.isError && <ErrorState error={restore.error} />}
          {selection(
            'competition',
            o.competitionId,
            (meets.data ?? [])
              .filter((x) => !x.headToHead)
              .map((x) => ({ id: x.id, name: (i18n.language === 'hi' ? x.nameHi : null) || x.name })),
            (id) => {
              update({ ...initial, competitionId: id });
              setParent(undefined);
              pin(undefined);
            },
          )}
          {meets.isError && <ErrorState error={meets.error} onRetry={() => void meets.refetch()} />}
          {input('question', turn, 'text', setTurn)}
          <Button variant="secondary" disabled={!turn.trim()} onClick={applyTurn}>
            {label('interpret')}
          </Button>
          <div className="grid gap-3 sm:grid-cols-2">
            {input('target', o.target, 'number', (v) => update({ ...o, target: Number(v) }), 1)}
            {input(
              'slots',
              o.preparationSlots,
              'number',
              (v) => update({ ...o, preparationSlots: Number(v) }),
              0,
            )}
          </div>
        </section>
        {events.isError && <ErrorState error={events.error} onRetry={() => void events.refetch()} />}
        {o.categories.map((c, i) => (
          <section className={panel} key={i}>
            <h2>
              {label('category')} {i + 1}
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {selection(
                'event',
                c.eventId,
                (events.data ?? []).map((x) => ({
                  id: x.id,
                  name: ((i18n.language === 'hi' ? x.nameHi : null) || x.name) + ' (' + x.unit + ')',
                })),
                (v) => edit(i, { eventId: v }),
              )}
              {selection(
                'age',
                c.ageCategory,
                (meet?.ageCategories ?? []).map((v) => ({ id: v, name: v })),
                (v) => edit(i, { ageCategory: v }),
              )}
              {selection(
                'sex',
                c.sex,
                ['F', 'M', 'X'].map((v) => ({ id: v, name: v })),
                (v) => edit(i, { sex: v as AwardCategory['sex'] }),
              )}
              {input('bornFrom', c.bornFrom, 'date', (v) => edit(i, { bornFrom: v }))}
              {input('bornThrough', c.bornThrough, 'date', (v) => edit(i, { bornThrough: v }))}
              {input('quota', c.entryLimit, 'number', (v) => edit(i, { entryLimit: Number(v) }), 0)}
              {input('awards', c.awards, 'number', (v) => edit(i, { awards: Number(v) }), 0)}
              {input('reference', c.reference ?? '', 'number', (v) =>
                edit(i, { reference: v ? Number(v) : null }),
              )}
              {input('source', c.source, 'text', (v) => edit(i, { source: v }))}
            </div>
            <label>
              <input
                type="checkbox"
                checked={!!c.camp}
                onChange={(e) =>
                  edit(i, {
                    camp: e.target.checked
                      ? { coachId: '', facilityId: '', on: '', capacity: 1, closed: false }
                      : undefined,
                  })
                }
              />{' '}
              {label('camp')}
            </label>
            {c.camp && (
              <div className="grid gap-3 sm:grid-cols-2">
                {selection('coach', c.camp.coachId, resources.data?.coaches ?? [], (v) =>
                  edit(i, { camp: { ...c.camp!, coachId: v, facilityId: '' } }),
                )}
                {selection(
                  'venue',
                  c.camp.facilityId,
                  (resources.data?.venues ?? [])
                    .filter(
                      (v) =>
                        v.institutionId ===
                        resources.data?.coaches.find((x) => x.id === c.camp?.coachId)?.institutionId,
                    )
                    .map((v) => ({ ...v, name: v.name + ' · ' + v.type })),
                  (v) => edit(i, { camp: { ...c.camp!, facilityId: v } }),
                )}
                {input('campDate', c.camp.on, 'date', (v) => edit(i, { camp: { ...c.camp!, on: v } }))}
                {input(
                  'campCapacity',
                  c.camp.capacity,
                  'number',
                  (v) => edit(i, { camp: { ...c.camp!, capacity: Number(v) } }),
                  0,
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={c.camp.closed}
                    onChange={(e) => edit(i, { camp: { ...c.camp!, closed: e.target.checked } })}
                  />{' '}
                  {label('closed')}
                </label>
              </div>
            )}
            {resources.isError && c.camp && (
              <ErrorState error={resources.error} onRetry={() => void resources.refetch()} />
            )}
            {o.categories.length > 1 && (
              <Button
                variant="ghost"
                onClick={() => update({ ...o, categories: o.categories.filter((_, n) => n !== i) })}
              >
                {label('remove')}
              </Button>
            )}
          </section>
        ))}
        <div>
          <Button
            variant="secondary"
            onClick={() => update({ ...o, categories: [...o.categories, { ...blank }] })}
          >
            {label('add')}
          </Button>
        </div>
        <label>
          <input
            type="checkbox"
            checked={o.programComplete}
            onChange={(e) => update({ ...o, programComplete: e.target.checked })}
          />{' '}
          {label('complete')}
        </label>
        {input('label', name, 'text', setName)}
        <div className="flex flex-wrap gap-3">
          <Button disabled={!valid} onClick={() => analyse.mutate(false)}>
            {label('run')}
          </Button>
          <Button variant="secondary" disabled={!valid || !name.trim()} onClick={() => save.mutate()}>
            {label('save')}
          </Button>
        </div>
      </fieldset>
      {!valid && <p>{label('needed')}</p>}
      <p role="status">{message && label(message)}</p>
      {(save.isError || analyse.isError) && <ErrorState error={save.error ?? analyse.error} />}
      {shown && (
        <section className={panel} aria-live="polite">
          <h2>{label('report')}</h2>
          <p>
            {label('bound')}: {shown.report.ceiling ?? label('unknown')} · {label('allocated')}:{' '}
            {shown.report.allocated} · {label('deficit')}: {shown.report.deficit ?? label('unknown')}
          </p>
          <p>{label('unvalidated')}</p>
          <ul>
            {shown.explanation.claims.map((c) => (
              <li key={c}>{label(c)}</li>
            ))}
          </ul>
          <p>{label(shown.explanation.mode === 'meta' ? 'metaMode' : 'localMode')}</p>
          <Button variant="secondary" disabled={busy} onClick={() => analyse.mutate(true)}>
            {label('explain')}
          </Button>
          {shown.report.categories.map((c, i) => (
            <div key={i}>
              <h3>
                {events.data?.find((e) => e.id === c.category.eventId)?.name} · {c.category.ageCategory} ·{' '}
                {c.category.sex}
              </h3>
              <p>
                {label('source')}: {c.category.source}
              </p>
              {c.registered !== null && (
                <p>
                  {label('coverage')} · {c.rows.length} / {c.registered}{' '}
                  {c.registered > 0 && (
                    <progress aria-label={label('coverage')} value={c.rows.length} max={c.registered} />
                  )}
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead>
                    <tr>
                      {['candidate', 'observed', 'mark', 'gap', 'action'].map((x) => (
                        <th key={x}>{label(x)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {c.rows.map((r) => (
                      <tr key={r.subject}>
                        <td>{r.subject}</td>
                        <td>
                          {r.observedOn}
                          <details>
                            <summary>
                              {label('history')} ({r.observations})
                            </summary>
                            {r.previous && (
                              <p>
                                {r.previous.observedOn} · {r.previous.value} {r.unit} · {label('improvement')}{' '}
                                {r.previous.improvement} {r.unit}
                              </p>
                            )}
                            {r.assessment && (
                              <p>
                                {label('assessment')} · {r.assessment.code} · {r.assessment.value}{' '}
                                {r.assessment.unit} · {r.assessment.on} ({r.assessment.method})
                              </p>
                            )}
                            <small>
                              {label('record')} {r.resultId}
                            </small>
                          </details>
                        </td>
                        <td>
                          {r.value} {r.unit}
                        </td>
                        <td>{r.shortfall ?? label('unknown')}</td>
                        <td>
                          {label(r.allocated ? 'prepare' : r.shortfall === null ? 'verify' : 'reserve')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!c.rows.length && <p>{label('empty')}</p>}
            </div>
          ))}
          <Button variant="secondary" onClick={() => pin(shown)}>
            {label('pin')}
          </Button>
          {baseline && <ScenarioComparison baseline={baseline} current={shown} />}
        </section>
      )}
      {parent &&
        saved.data?.some((r) => r.id === parent && canonicalJson(r.objective) === canonicalJson(o)) && (
          <SavedRuns
            key={parent}
            revisionId={parent}
            onOpen={(r) => {
              show(r);
              pin(r);
            }}
          />
        )}
      <ReviewPanel
        revisionId={
          saved.data?.find(
            (r) => r.id === parent && r.label === name && canonicalJson(r.objective) === canonicalJson(o),
          )?.id
        }
      />
    </main>
  );
}
