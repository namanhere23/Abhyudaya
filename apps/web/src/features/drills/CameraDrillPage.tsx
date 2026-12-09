import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mic, Save, ScanLine } from 'lucide-react';
import { drillRule, type DrillRule } from '@khel/core/video/drill-rule';
import type { ApiClient } from '@khel/api-client';
import { useSession } from '../../lib/session';
import { Button } from '../../components/ui/Button';
import { Input, Select, Textarea } from '../../components/ui/fields';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useSessionDictation } from '../training/use-session-dictation';
import { RuleEditor } from './RuleEditor';
import { DrillRecording } from './DrillRecording';
import { VideoExerciseWorkflow, type ExerciseView } from './VideoExerciseWorkflow';

type Library = Awaited<ReturnType<ApiClient['drills']['list']>>;
export function CameraDrillPage() {
  const { client, me } = useSession();
  const [params] = useSearchParams();
  const key = ['camera-drills', me?.position.id, me?.user.id];
  const q = useQuery({ queryKey: key, queryFn: () => client.drills.list() });
  if (q.isPending) return <Skeleton className="h-48" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <Workspace
      key={key.join('/') + '/' + (params.get('athlete') ?? '')}
      data={q.data}
      athleteId={params.get('athlete')}
    />
  );
}
function Workspace({ data, athleteId }: { data: Library; athleteId: string | null }) {
  const { t, i18n } = useTranslation(),
    { client, me } = useSession(),
    qc = useQueryClient();
  const lang = i18n.language.startsWith('hi') ? 'hi' : 'en';
  const [selectedAthlete, setSelectedAthlete] = useState(athleteId ?? ''),
    [search, setSearch] = useState('');
  const athletes = useQuery({
    queryKey: ['drill-roster', me?.position.id, search],
    queryFn: () => client.registry.athletes.list({ q: search, limit: 25 }),
    enabled: !athleteId,
  });
  const speech = useSessionDictation();
  const [title, setTitle] = useState(t('drills.starterName')),
    [rule, setRule] = useState<DrillRule>(data.starter),
    [applied, setApplied] = useState<DrillRule | null>(null);
  const [feedback, setFeedback] = useState(''),
    [busy, setBusy] = useState(false),
    [clarification, setClarification] = useState(''),
    [needsEdit, setNeedsEdit] = useState(false);
  const loadFile = useRef<HTMLInputElement>(null);
  const valid = drillRule.safeParse(rule).success && title.trim().length > 0 && title.length <= 120;
  const current = JSON.stringify(applied) === JSON.stringify(rule);
  function edit(next: DrillRule) {
    setRule(next);
    setNeedsEdit(false);
    setFeedback('');
  }
  async function compile() {
    const words = [clarification, speech.text].filter(Boolean).join('\n');
    if (!words.trim() || words.length > 3000) return;
    setBusy(true);
    setFeedback('');
    try {
      const result = await client.drills.draft(words, lang, valid ? { title, rule } : undefined);
      if (result.status === 'ready') {
        setRule(result.rule);
        setNeedsEdit(false);
        setTitle(result.title);
        setClarification('');
        setFeedback(t('drills.review'));
      } else {
        setNeedsEdit(result.status !== 'unavailable');
        setFeedback(result.message);
        if (result.status === 'clarify' && data.aiAvailable) {
          setClarification(words + '\n' + result.message);
          speech.edit('');
        }
      }
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : t('drills.failed'));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    try {
      await client.drills.save({ title, rule });
      await qc.invalidateQueries({ queryKey: ['camera-drills'] });
      setFeedback(t('drills.saved'));
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : t('drills.failed'));
    } finally {
      setBusy(false);
    }
  }
  function share() {
    const uri = URL.createObjectURL(
      new Blob([JSON.stringify({ title, rule }, null, 2)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = uri;
    a.download = 'camera-drill.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(uri), 1000);
  }
  async function read(file: File) {
    try {
      if (file.size > 65000) throw new Error();
      const o: unknown = JSON.parse(await file.text());
      if (
        !o ||
        typeof o !== 'object' ||
        !('title' in o) ||
        typeof o.title !== 'string' ||
        !o.title.trim() ||
        o.title.length > 120 ||
        !('rule' in o)
      )
        throw new Error();
      edit(drillRule.parse(o.rule));
      setTitle(o.title);
      setClarification('');
      setFeedback(t('drills.review'));
    } catch {
      setFeedback(t('drills.invalidFile'));
    }
  }
  const [parameters, setParameters] = useSearchParams();
  const stage = parameters.get('stage');
  const view: ExerciseView = stage === 'coach' || stage === 'athlete' ? stage : 'rules';
  function setView(next: ExerciseView, exercise?: string) {
    const updated = new URLSearchParams(parameters);
    if (next === 'rules') updated.delete('stage');
    else updated.set('stage', next);
    if (exercise !== undefined) {
      if (exercise) updated.set('exercise', exercise);
      else updated.delete('exercise');
    }
    setParameters(updated, { replace: true, preventScrollReset: true });
  }
  const picker = !athleteId && (
    <div className="mt-2 grid gap-2">
      <Input
        aria-label={t('drills.searchAthlete')}
        placeholder={t('drills.searchAthlete')}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <Select
        aria-label={t('drills.chooseAthlete')}
        value={selectedAthlete}
        onChange={(e) => setSelectedAthlete(e.target.value)}
      >
        <option value="">{t('drills.chooseAthlete')}</option>
        {athletes.data?.items.map((a) => (
          <option key={a.id} value={a.id}>
            {(lang === 'hi' && a.nameHi) || a.nameEn} · {a.humanId}
          </option>
        ))}
      </Select>
      {athletes.isError && <ErrorState error={athletes.error} onRetry={() => void athletes.refetch()} />}
    </div>
  );
  return (
    <div className="grid min-w-0 gap-5">
      <header className="border-s-4 border-action ps-4">
        <h1 className="text-3xl font-bold tracking-tight">{t('drills.title')}</h1>
        <p className="mt-1 text-ink-muted">{t('drills.intro')}</p>
      </header>
      <VideoExerciseWorkflow
        selected={parameters.get('exercise') ?? ''}
        view={view}
        setView={setView}
        library={data.library}
        demo={data.demo}
        athleteId={selectedAthlete}
        picker={picker}
      />
      <div
        className={
          view === 'rules' ? 'grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' : 'hidden'
        }
      >
        <div className="grid min-w-0 gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-4">
          <DrillRecording
            key={selectedAthlete}
            athleteId={selectedAthlete || null}
            demo={data.demo}
            rule={applied}
          />
          {!athleteId && (
            <details>
              <summary className="cursor-pointer font-semibold">{t('drills.chooseAthlete')}</summary>
              {view === 'rules' && picker}
            </details>
          )}
        </div>
        <section className="grid min-w-0 gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-4">
          <h2 className="text-xl font-semibold">{t('drills.describe')}</h2>
          <label className="grid gap-1 text-sm font-medium">
            {t('drills.instruction')}
            <Textarea
              maxLength={3000}
              value={speech.text}
              placeholder={t('drills.example')}
              disabled={busy}
              onChange={(e) => speech.edit(e.target.value)}
            />
          </label>
          {clarification && (
            <div className="text-sm">
              {t('drills.reply')}{' '}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setClarification('');
                  setFeedback('');
                  setNeedsEdit(false);
                }}
              >
                {t('drills.restart')}
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              loading={busy}
              disabled={
                !data.aiAvailable ||
                !speech.text.trim() ||
                speech.phase !== 'idle' ||
                speech.text.length + clarification.length > 2999
              }
              onClick={() => void compile()}
            >
              {t('drills.makeRule')}
            </Button>
            {speech.available && (
              <Button
                variant="secondary"
                disabled={busy}
                icon={<Mic size={15} />}
                onClick={() =>
                  speech.phase === 'idle' ? speech.start(lang === 'hi' ? 'hi-IN' : 'en-IN') : speech.stop()
                }
              >
                {t(
                  speech.phase !== 'idle'
                    ? 'drills.stop'
                    : speech.useDevice && !speech.deviceReady
                      ? 'training.voice.prepareDevice'
                      : 'drills.speak',
                )}
              </Button>
            )}
          </div>
          {speech.error && <p role="status">{t(speech.error)}</p>}
          {!data.aiAvailable && <p className="text-sm text-ink-muted">{t('drills.noAI')}</p>}
          {feedback && (
            <p role="status" className="rounded border border-line p-2 text-sm">
              {feedback}
            </p>
          )}
          <label className="grid gap-1 text-sm font-medium">
            {t('drills.name')}
            <Input maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div className="grid gap-2 border-s-2 border-action ps-3 text-sm">
            {rule.goal && (
              <p className="font-semibold">
                {t('drills.goalTarget', { count: rule.goal.repetitions })}{' '}
                {rule.goal.withinMs !== undefined &&
                  t('drills.goalWindow', { seconds: rule.goal.withinMs / 1000 })}
              </p>
            )}
            {[...(rule.mode === 'cycle' ? [rule.ready] : []), ...rule.steps].map((pose, i) => (
              <div key={i}>
                <strong>
                  {rule.mode === 'cycle' && i === 0
                    ? t('drills.ready')
                    : t('drills.step', { n: rule.mode === 'cycle' ? i : i + 1 })}
                </strong>
                <p>
                  {pose.conditions
                    .map((c) =>
                      [
                        t('drills.metrics.' + c.measure),
                        [c.a, c.b, ...(c.measure === 'angle' ? [c.c ?? ''] : [])]
                          .map((p) =>
                            p
                              .split('.')
                              .map((k) => t('drills.point.' + k))
                              .join(' '),
                          )
                          .join(' → '),
                        t('drills.comparison.' + c.compare),
                        String(c.value) + (c.measure === 'angle' ? '°' : '%'),
                      ].join(' · '),
                    )
                    .join(pose.match === 'all' ? ' & ' : ' / ')}
                </p>
                {'holdMs' in pose && (
                  <span>
                    {t('drills.seconds')} · {Number(pose.holdMs) / 1000}
                  </span>
                )}
              </div>
            ))}
          </div>
          <details className="rounded border border-line p-3">
            <summary className="cursor-pointer font-semibold">{t('drills.edit')}</summary>
            <div className="mt-3">
              <RuleEditor rule={rule} onChange={edit} />
            </div>
          </details>
          {!valid && <p className="text-sm text-danger">{t('drills.invalid')}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              icon={<ScanLine size={15} />}
              disabled={busy || !valid || needsEdit}
              onClick={() => {
                setApplied(structuredClone(rule));
                setFeedback(t('drills.applied'));
              }}
            >
              {t('drills.apply')}
            </Button>
            <Button
              variant="secondary"
              icon={<Save size={15} />}
              disabled={busy || !valid || !current}
              onClick={() => void save()}
            >
              {t('drills.save')}
            </Button>
          </div>
          <details>
            <summary className="cursor-pointer font-semibold">
              {t('drills.library', { n: data.library.length })}
            </summary>
            <div className="mt-2 grid gap-2">
              {data.library.map((d) => (
                <button
                  key={d.id}
                  className="text-start text-action underline"
                  onClick={() => {
                    setTitle(d.title);
                    edit(d.rule);
                    setApplied(d.rule);
                    setClarification('');
                    setFeedback(t('drills.applied'));
                  }}
                >
                  {d.title}
                </button>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" disabled={!valid || !current} onClick={share}>
                  {t('drills.share')}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => loadFile.current?.click()}>
                  {t('drills.import')}
                </Button>
              </div>
              <input
                ref={loadFile}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void read(f);
                  e.target.value = '';
                }}
              />
            </div>
          </details>
        </section>
      </div>
    </div>
  );
}
