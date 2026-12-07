import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { GoalInput, GoalPatch, GoalPreview, MetricSummary, TestScore } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Input, Select, Textarea } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { fmt } from '../analytics';
import { pick, useLang } from '../registry/shared';
import { GoalCard, Roadmap, type GoalActor } from './GoalCard';

/** Goals with progress, and the development roadmap (P11-T05). */
export function GoalsTab({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const { client, can, me } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const q = useQuery({
    queryKey: ['insights', 'goals', athleteId],
    queryFn: () => client.insights.goals.list(athleteId),
  });
  const role = me?.position.role;
  const manage = can('goals.manage') !== undefined;
  const actor: GoalActor = !manage
    ? 'viewer'
    : role === 'athlete' || role === 'guardian'
      ? 'athlete'
      : 'coach';
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: GoalPatch }) => client.insights.goals.update(id, patch),
    onSuccess: async () => {
      toast({ message: t('profile.goals.updated'), tone: 'success' });
      await qc.invalidateQueries({ queryKey: ['insights'] });
    },
  });
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const { goals, timeline } = q.data;
  const open = goals.filter((g) => g.status === 'active' || g.status === 'proposed');
  const closed = goals.filter((g) => !(g.status === 'active' || g.status === 'proposed'));
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section aria-labelledby="goals-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="goals-title" className="text-base font-semibold text-ink">
            {t('profile.goals.title')}
          </h2>
          {actor !== 'viewer' && (
            <Button size="sm" onClick={() => setAdding(true)}>
              {actor === 'athlete' ? t('profile.goals.propose') : t('profile.goals.add')}
            </Button>
          )}
        </div>
        {update.isError && <ErrorState error={update.error} />}
        {goals.length === 0 ? (
          <EmptyState>{t('profile.goals.empty')}</EmptyState>
        ) : (
          [...open, ...closed].map((g) => (
            <GoalCard
              key={g.id}
              goal={g}
              actor={actor}
              busy={update.isPending && update.variables?.id === g.id}
              onAction={(patch) => update.mutate({ id: g.id, patch })}
            />
          ))
        )}
      </section>
      <Card className="self-start">
        <CardHeader title={t('profile.goals.roadmap.title')} />
        <CardBody>
          <Roadmap items={timeline} />
        </CardBody>
      </Card>
      {adding && <AddGoalDialog athleteId={athleteId} actor={actor} onClose={() => setAdding(false)} />}
    </div>
  );
}

/** Add (coach) or propose (athlete) a goal; milestones are suggested from the benchmark ladder. */
function AddGoalDialog({
  athleteId,
  actor,
  onClose,
}: {
  athleteId: string;
  actor: GoalActor;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const analytics = useQuery({
    queryKey: ['analytics', 'athlete', athleteId],
    queryFn: () => client.analytics.forAthlete(athleteId),
  });
  const [kind, setKind] = useState<GoalInput['kind']>('test');
  const [code, setCode] = useState('');
  const [titleEn, setTitle] = useState('');
  const [target, setTarget] = useState('');
  const [targetDate, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [preview, setPreview] = useState<GoalPreview | null>(null);
  const [tried, setTried] = useState(false);

  const tests: TestScore[] = (analytics.data?.tests ?? []).filter((x) => !x.isGrowth);
  const metrics: MetricSummary[] = analytics.data?.metrics ?? [];
  const input = (): GoalInput => ({
    kind,
    titleEn: titleEn.trim(),
    testCode: kind === 'test' ? code : null,
    metricCode: kind === 'metric' ? code : null,
    targetValue: kind === 'custom' || target === '' ? null : Number(target),
    targetDate,
    notes: notes.trim() || null,
  });
  const missing = {
    code: kind !== 'custom' && !code,
    title: !titleEn.trim(),
    target: kind !== 'custom' && (target === '' || Number.isNaN(Number(target))),
    date: !targetDate,
  };
  const valid = !Object.values(missing).some(Boolean);
  const suggest = useMutation({
    mutationFn: () => client.insights.goals.preview(athleteId, input()),
    onSuccess: setPreview,
  });
  const save = useMutation({
    mutationFn: () => client.insights.goals.create(athleteId, input()),
    onSuccess: async () => {
      toast({
        message: actor === 'athlete' ? t('profile.goals.proposed') : t('profile.goals.created'),
        tone: 'success',
      });
      await qc.invalidateQueries({ queryKey: ['insights'] });
      onClose();
    },
  });
  const req = (bad: boolean) => (tried && bad ? t('profile.goals.form.required') : undefined);
  const current =
    kind === 'test'
      ? tests.find((x) => x.testCode === code)
      : kind === 'metric'
        ? metrics.find((m) => m.code === code)
        : undefined;
  const currentText = current
    ? 'testCode' in current
      ? t('profile.goals.form.current', { value: fmt(current.value, current.decimals), unit: current.unit })
      : current.score !== null
        ? t('profile.goals.form.current', { value: fmt(current.score, 0), unit: '' })
        : t('profile.goals.form.noCurrent')
    : undefined;

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title={actor === 'athlete' ? t('profile.goals.propose') : t('profile.goals.add')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              setTried(true);
              if (valid) save.mutate();
            }}
          >
            {actor === 'athlete' ? t('profile.goals.form.send') : t('profile.goals.form.save')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('profile.goals.form.kind')}>
          {({ id }) => (
            <Select
              id={id}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as GoalInput['kind']);
                setCode('');
                setPreview(null);
              }}
            >
              {(['test', 'metric', 'custom'] as const).map((k) => (
                <option key={k} value={k}>
                  {t(`profile.goals.kind.${k}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {kind !== 'custom' && (
          <Field
            label={kind === 'test' ? t('profile.goals.form.test') : t('profile.goals.form.metric')}
            hint={currentText}
            error={req(missing.code)}
            required
          >
            {({ id, describedBy, invalid }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setPreview(null);
                }}
              >
                <option value="" />
                {kind === 'test'
                  ? tests.map((x) => (
                      <option key={x.testCode} value={x.testCode}>
                        {pick(lang, x.nameEn, x.nameHi)}
                      </option>
                    ))
                  : metrics.map((m) => (
                      <option key={m.code} value={m.code}>
                        {pick(lang, m.nameEn, m.nameHi)}
                      </option>
                    ))}
              </Select>
            )}
          </Field>
        )}
        <Field
          label={t('profile.goals.form.title')}
          hint={t('profile.goals.form.titleHint')}
          error={req(missing.title)}
          required
          className="sm:col-span-2"
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={titleEn}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
            />
          )}
        </Field>
        {kind !== 'custom' && (
          <Field label={t('profile.goals.form.target')} error={req(missing.target)} required>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                inputMode="decimal"
                value={target}
                onChange={(e) => {
                  setTarget(e.target.value);
                  setPreview(null);
                }}
              />
            )}
          </Field>
        )}
        <Field label={t('profile.goals.form.targetDate')} error={req(missing.date)} required>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="date"
              aria-describedby={describedBy}
              aria-invalid={invalid}
              value={targetDate}
              onChange={(e) => {
                setDate(e.target.value);
                setPreview(null);
              }}
            />
          )}
        </Field>
        <Field label={t('profile.goals.form.notes')} className="sm:col-span-2">
          {({ id }) => <Textarea id={id} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        {kind !== 'custom' && (
          <div className="flex flex-col gap-2 sm:col-span-2">
            <div>
              <Button
                variant="secondary"
                size="sm"
                loading={suggest.isPending}
                onClick={() => {
                  setTried(true);
                  if (valid) suggest.mutate();
                }}
              >
                {t('profile.goals.form.preview')}
              </Button>
            </div>
            {suggest.isError && <ErrorState error={suggest.error} />}
            {save.isError && <ErrorState error={save.error} />}
            {preview && (
              <section aria-labelledby="ms-title">
                <h3 id="ms-title" className="text-sm font-semibold text-ink">
                  {t('profile.goals.form.milestones')}
                </h3>
                <p className="text-xs text-ink-muted">{t('profile.goals.form.milestonesHint')}</p>
                <ol className="mt-2 flex flex-col gap-1 text-sm">
                  {preview.milestones.map((m) => (
                    <li key={`${m.level}-${m.dueOn}`} className="flex justify-between gap-2">
                      <span>{pick(lang, m.titleEn, m.titleHi)}</span>
                      <span className="text-ink-muted tabular">
                        {`${fmt(m.targetValue, 2)} ${preview.unit ?? ''} · ${fmtDate(m.dueOn)}`}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
