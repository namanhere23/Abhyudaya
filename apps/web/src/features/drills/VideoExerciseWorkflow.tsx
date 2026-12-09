import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Video, ScanLine } from 'lucide-react';
import type { ApiClient } from '@khel/api-client';
import { learnDrill, suggestRep } from '@khel/core/video/learn-drill';
import type { DrillRule } from '@khel/core/video/drill-rule';
import { Button } from '../../components/ui/Button';
import { Input, Select } from '../../components/ui/fields';
import { useSession } from '../../lib/session';
import { DrillRecording } from './DrillRecording';
import { describeCheck } from './describe-check';
import type { TrackedClip } from './sample';

type Saved = Awaited<ReturnType<ApiClient['drills']['list']>>['library'][number];
export type ExerciseView = 'rules' | 'coach' | 'athlete';
function Positions({ rule }: { rule: DrillRule }) {
  const { t } = useTranslation();
  const positions = rule.mode === 'cycle' ? [rule.ready, ...rule.steps] : rule.steps;
  return (
    <details className="rounded border border-line p-3">
      <summary className="cursor-pointer font-semibold">{t('teach.positions')}</summary>
      {positions.map((p, i) => (
        <div className="mt-2" key={i}>
          <strong>
            {rule.mode === 'cycle' && i === 0
              ? t('drills.ready')
              : t('drills.step', { n: rule.mode === 'cycle' ? i : i + 1 })}
          </strong>
          <ul className="list-inside list-disc text-sm">
            {p.conditions.map((c, j) => (
              <li key={j}>{describeCheck(t, c)}</li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  );
}

function CoachRep({
  clip,
  frame,
  save,
  saving,
}: {
  clip: TrackedClip;
  frame: number;
  save: (name: string, rule: DrillRule) => void;
  saving: boolean;
}) {
  const { t } = useTranslation();
  const automatic = useMemo(() => suggestRep(clip.frames, clip.aspect), [clip]);
  const [range, setRange] = useState(automatic ?? { first: 0, last: clip.frames.length - 1 });
  const [name, setName] = useState(''),
    [margin, setMargin] = useState('');
  const marginOk = margin === '' || (Number(margin) > 0 && Number(margin) <= 45);
  const result = useMemo(
    () => learnDrill(clip.frames, clip.aspect, range, margin ? Number(margin) : undefined),
    [clip, range, margin],
  );
  return (
    <div className="grid gap-3 border-t border-line pt-4">
      <h3 className="font-semibold">{t('teach.reviewRep')}</h3>
      <p className="text-sm">
        {t('teach.repTime', {
          start: (range.first / clip.fps).toFixed(2),
          end: (range.last / clip.fps).toFixed(2),
        })}
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer text-action">{t('teach.changeRep')}</summary>
        <p className="my-2">{t('teach.trimHint')}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setRange({ ...range, first: frame })}>
            {t('teach.markStart')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setRange({ ...range, last: frame })}>
            {t('teach.markEnd')}
          </Button>
          {automatic && (
            <Button size="sm" variant="ghost" onClick={() => setRange(automatic)}>
              {t('teach.resetRange')}
            </Button>
          )}
        </div>
        <label className="mt-3 grid gap-1">
          {t('teach.margin')}
          <Input
            type="number"
            min={1}
            max={45}
            placeholder={t('teach.auto')}
            value={margin}
            onChange={(e) => setMargin(e.target.value)}
          />
        </label>
      </details>
      {!result.ok && <p role="status">{t('teach.problem.' + result.reason)}</p>}
      {result.ok && <Positions rule={result.rule} />}
      <label className="grid gap-1 text-sm font-medium">
        {t('teach.name')}
        <Input maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <Button
        loading={saving}
        disabled={!result.ok || !name.trim() || !marginOk || saving}
        onClick={() => {
          if (result.ok) save(name.trim(), result.rule);
        }}
      >
        {t('teach.saveAndCheck')}
      </Button>
    </div>
  );
}

export function VideoExerciseWorkflow({
  selected,
  view,
  setView,
  library,
  demo,
  athleteId,
  picker,
}: {
  view: ExerciseView;
  selected: string;
  setView: (v: ExerciseView, exercise?: string) => void;
  library: Saved[];
  demo: boolean;
  athleteId: string;
  picker: ReactNode;
}) {
  const { t } = useTranslation(),
    { client } = useSession(),
    qc = useQueryClient();
  const [justSaved, setJustSaved] = useState<Saved | null>(null);
  const [saving, setSaving] = useState(false),
    [error, setError] = useState('');
  const choices =
    justSaved && !library.some((d) => d.id === justSaved.id) ? [justSaved, ...library] : library;
  const exercise = choices.find((d) => d.id === selected);
  async function save(title: string, rule: DrillRule) {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const { id } = await client.drills.save({ title, rule });
      setJustSaved({ id, title, rule, createdAt: new Date().toISOString() });
      setView('athlete', id);
      void qc.invalidateQueries({ queryKey: ['camera-drills'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('drills.failed'));
    } finally {
      setSaving(false);
    }
  }
  return (
    <section className="grid gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap gap-2">
        <Button
          icon={<Video size={17} />}
          aria-pressed={view === 'coach'}
          disabled={saving}
          variant={view === 'athlete' ? 'secondary' : 'primary'}
          onClick={() => setView('coach')}
        >
          {t('teach.teach')}
        </Button>
        <Button
          icon={<ScanLine size={17} />}
          aria-pressed={view === 'athlete'}
          disabled={saving}
          variant={view === 'athlete' ? 'primary' : 'secondary'}
          onClick={() => setView('athlete')}
        >
          {t('teach.use')}
        </Button>
        {view !== 'rules' && (
          <Button variant="ghost" disabled={saving} onClick={() => setView('rules')}>
            {t('teach.manual')}
          </Button>
        )}
      </div>
      {view === 'coach' && (
        <DrillRecording
          purpose="coach"
          athleteId={null}
          demo={demo}
          rule={null}
          renderTracked={(clip, frame) => <CoachRep clip={clip} frame={frame} save={save} saving={saving} />}
        />
      )}
      {view === 'athlete' && (
        <div className="grid gap-4">
          {justSaved && justSaved.id === selected && (
            <p role="status" className="font-medium">
              {t('teach.saved', { name: justSaved.title })}
            </p>
          )}
          <label className="grid gap-1 text-sm font-medium">
            {t('teach.savedExercise')}
            <Select value={exercise?.id ?? ''} onChange={(e) => setView('athlete', e.target.value)}>
              <option value="">{t('teach.pickExercise')}</option>
              {choices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </Select>
          </label>
          {!choices.length && <p>{t('teach.none')}</p>}
          {exercise && (
            <>
              <Positions rule={exercise.rule} />
              {picker}
              <DrillRecording
                key={exercise.id + '/' + athleteId}
                purpose="athlete"
                athleteId={athleteId || null}
                rule={exercise.rule}
                demo={false}
              />
            </>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
