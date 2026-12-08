import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  ApiError,
  NetworkError,
  type RosterEntry,
  type SessionDetail,
  type SquadRoster,
} from '@khel/api-client';
import { marksToSave, needsApproval, type MarkState, type SessionSave } from '@khel/core';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { useToast } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';
import { fmtDate, fmtNumber } from '../../lib/format';
import { offlineQueue, queueOwner } from '../../lib/offline-queue';
import { useDraftRecovery } from '../../lib/draft-recovery';
import { sessionDraft, isSessionDraft } from '../../lib/draft-policies';
import { DraftNotice, UnsavedChangesGuard } from '../../components/recovery/DraftRecovery';
import { useSession } from '../../lib/session';
import { SelectField, TextField, TextAreaField } from '../registry/form';
import { pick, problemFields, todayIso, useLang } from '../registry/shared';
import { PassAroundPanel } from './PassAroundPanel';
import { RosterGrid } from './RosterGrid';
import { RpeScale } from './RpeScale';
import { SessionSide } from './SessionSide';
import { ApprovalBadge, useCodes, useVocabulary } from './shared';
import { VoicePanel } from './VoicePanel';
import type { ChatField } from './session-chat';

export interface SessionFormValues {
  sessionDate: string;
  startTime: string;
  actualMinutes: number;
  squadRpe: number;
  typeTags: string[];
  notes: string;
  marks: Record<string, MarkState>;
  /** Each athlete's own effort (pass-around mode); missing or null follows the squad effort. */
  efforts?: Record<string, number | null>;
}

/** The session and its attendance, saved together; offline saves wait in the device queue. */
export function SessionForm({
  id,
  squad,
  roster,
  session,
  initial,
  canEdit,
  onSaved,
}: {
  id: string;
  squad: SquadRoster;
  roster: RosterEntry[];
  session?: SessionDetail;
  initial: SessionFormValues;
  canEdit: boolean;
  onSaved?: () => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, me } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [v, setV] = useState(initial);
  const [templateId, setTemplateId] = useState('');
  const [usedVoice, setUsedVoice] = useState(false);
  const [voicePending, setVoicePending] = useState(false);
  const [known, setKnown] = useState<ReadonlySet<ChatField>>(
    () =>
      new Set(
        session
          ? ([
              'minutes',
              'rpe',
              'date',
              'start',
              ...(initial.typeTags.length ? ['type' as const] : []),
            ] as ChatField[])
          : [],
      ),
  );
  const confirm = (fields: ChatField[]) => setKnown((previous) => new Set([...previous, ...fields]));
  const unconfirm = (field: ChatField) =>
    setKnown((previous) => {
      const next = new Set(previous);
      next.delete(field);
      return next;
    });
  const confirmed = (field: ChatField) => !usedVoice || known.has(field);
  const initialEfforts = initial.efforts ?? {};
  const [passAround, setPassAround] = useState(Object.values(initialEfforts).some((e) => e !== null));
  const [efforts, setEfforts] = useState<Record<string, number | null>>(initialEfforts);
  const owner = me ? queueOwner(me) : '';
  const draftValue = { ...v, efforts: passAround ? efforts : {} };
  const recovery = useDraftRecovery({
    owner,
    entity: session
      ? `session:${id}:v${session.version}`
      : `session:new:${squad.squadId}:${initial.sessionDate}:${initial.startTime}`,
    value: draftValue,
    initial: { ...initial, efforts: initial.efforts ?? {} },
    serialize: sessionDraft,
    validate: isSessionDraft,
    enabled: canEdit,
  });
  const vocab = useVocabulary(canEdit);
  const types = useCodes('session_type');
  const templates = useQuery({
    queryKey: ['training', 'templates', squad.sportId],
    queryFn: () => client.training.templates(squad.sportId),
    enabled: canEdit && !session,
    staleTime: 30 * 60_000,
  });
  const late = needsApproval(v.sessionDate, todayIso(), squad.lateEntryDays);
  const set = <K extends keyof SessionFormValues>(k: K, val: SessionFormValues[K]) => {
    const field = {
      actualMinutes: 'minutes',
      squadRpe: 'rpe',
      typeTags: 'type',
      sessionDate: 'date',
      startTime: 'start',
    } as const;
    if (k in field) confirm([field[k as keyof typeof field]]);
    setV((x) => ({ ...x, [k]: val }));
  };

  const save = useMutation({
    mutationFn: async () => {
      const body: SessionSave = {
        squadId: squad.squadId,
        sessionDate: v.sessionDate,
        startTime: v.startTime || null,
        actualMinutes: v.actualMinutes,
        squadRpe: v.squadRpe,
        typeTags: v.typeTags,
        notes: v.notes.trim() || null,
        source: usedVoice ? 'voice' : 'manual',
        marks: marksToSave(
          Object.fromEntries(
            Object.entries(initial.marks).map(([id, m]) => [id, { ...m, rpe: initialEfforts[id] ?? null }]),
          ),
          v.marks,
          passAround ? efforts : {},
          v.squadRpe,
        ),
        version: session?.version,
      };
      try {
        return { queued: false, res: await client.training.sessions.save(id, body) };
      } catch (err) {
        if (!(err instanceof NetworkError)) throw err;
        await offlineQueue.enqueue(
          {
            method: 'PUT',
            path: `/training/sessions/${id}`,
            body,
            idempotencyKey: `${id}:${session?.version ?? 0}`,
            label: `${squad.name} · ${fmtDate(v.sessionDate)}`,
          },
          owner,
        );
        return { queued: true, res: null };
      }
    },
    onSuccess: async ({ queued, res }) => {
      recovery.clear();
      if (queued) toast({ message: t('training.sessions.queued'), tone: 'info' });
      else if (res?.approvalStatus === 'pending')
        toast({ message: t('training.sessions.savedPending', { days: squad.lateEntryDays }), tone: 'info' });
      else toast({ message: t('training.sessions.saved'), tone: 'success' });
      await qc.invalidateQueries({ queryKey: ['training'] });
      if (!queued) onSaved?.();
    },
  });
  const errs = problemFields(save.error);
  const stale = save.error instanceof ApiError && save.error.status === 412;
  const load = Math.round(v.actualMinutes * v.squadRpe);

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div
        className="flex flex-col gap-5"
        onChangeCapture={recovery.changed}
        onClickCapture={recovery.changed}
      >
        <UnsavedChangesGuard dirty={canEdit && recovery.dirty} shouldBlock={recovery.shouldBlock} />
        <DraftNotice
          kind="session"
          pending={!!recovery.pending}
          saved={recovery.saved}
          onDiscard={recovery.discard}
          onRestore={() => {
            const draft = recovery.restore();
            if (draft) {
              const allowed = new Set(roster.filter((r) => r.canRecord).map((r) => r.id));
              const marks = Object.fromEntries(
                Object.entries(draft.marks).filter(([athlete]) => allowed.has(athlete)),
              );
              const ownEfforts = Object.fromEntries(
                Object.entries(draft.efforts ?? {}).filter(([athlete]) => allowed.has(athlete)),
              );
              setV({ ...draft, marks, notes: v.notes });
              setTemplateId('');
              setKnown(new Set());
              setEfforts(ownEfforts);
              setPassAround(Object.keys(draft.efforts ?? {}).length > 0);
            }
          }}
        />
        {session && (
          <header className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {t('training.sessions.editTitle', { date: fmtDate(session.sessionDate) })}
            </h1>
            <ApprovalBadge status={session.approvalStatus} />
          </header>
        )}
        {!canEdit && <p className="text-ink-muted">{t('training.sessions.readOnly')}</p>}
        <Card>
          <CardBody className="flex flex-col gap-4">
            {canEdit && !session && (templates.data?.length ?? 0) > 0 && (
              <SelectField
                label={t('training.sessions.template')}
                value={templateId}
                placeholder={t('training.sessions.templateNone')}
                onChange={(tid) => {
                  setTemplateId(tid);
                  const tpl = templates.data?.find((x) => x.id === tid);
                  if (tpl) {
                    confirm(['minutes', 'rpe', 'type']);
                    setV((x) => ({
                      ...x,
                      actualMinutes: tpl.defaultMinutes,
                      squadRpe: tpl.defaultRpe,
                      typeTags: tpl.typeTags,
                    }));
                  }
                }}
                options={(templates.data ?? []).map((x) => ({
                  value: x.id,
                  label: pick(lang, x.name, x.nameHi),
                }))}
              />
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <TextField
                label={t('training.sessions.date')}
                type="date"
                value={confirmed('date') ? v.sessionDate : ''}
                onChange={(d) => {
                  set('sessionDate', d);
                  if (!d) unconfirm('date');
                }}
                error={errs.sessionDate}
                required
              />
              <TextField
                label={t('training.sessions.start')}
                type="time"
                value={confirmed('start') ? v.startTime : ''}
                onChange={(s) => set('startTime', s)}
                error={errs.startTime}
              />
              <TextField
                label={t('training.sessions.minutes')}
                type="number"
                inputMode="numeric"
                value={confirmed('minutes') ? String(v.actualMinutes) : ''}
                onChange={(m) => {
                  set('actualMinutes', Math.max(0, Math.round(Number(m) || 0)));
                  if (!m) unconfirm('minutes');
                }}
                error={errs.actualMinutes}
                required
              />
            </div>
            {late && canEdit && (
              <p role="note" className="rounded-[var(--radius-input)] bg-insight-soft px-3 py-2 text-sm">
                {t('training.sessions.late', { days: squad.lateEntryDays })}
              </p>
            )}
            <RpeScale
              label={t('training.sessions.rpe')}
              value={confirmed('rpe') ? v.squadRpe : null}
              onChange={(r) => set('squadRpe', r)}
              anchors={vocab.data?.rpeAnchors ?? []}
              disabled={!canEdit}
            />
            {confirmed('minutes') && confirmed('rpe') && (
              <p className="text-sm text-ink-muted tabular">
                {t('training.sessions.load', { load: fmtNumber(load) })} · {t('training.sessions.loadHint')}
              </p>
            )}
            <fieldset>
              <legend className="text-sm font-medium">{t('training.sessions.types')}</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {types.map((c) => {
                  const on = v.typeTags.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      aria-pressed={on}
                      disabled={!canEdit}
                      onClick={() =>
                        set('typeTags', on ? v.typeTags.filter((x) => x !== c.code) : [...v.typeTags, c.code])
                      }
                      className={cn(
                        'h-9 rounded-full border px-3 text-sm',
                        on
                          ? 'border-transparent bg-action text-action-ink'
                          : 'border-line-strong hover:bg-sunken',
                      )}
                    >
                      {pick(lang, c.labelEn, c.labelHi)}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <TextAreaField
              label={t('training.sessions.notes')}
              value={v.notes}
              onChange={(text) => set('notes', text)}
              rows={2}
              disabled={!canEdit}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('training.roster.title')} />
          <CardBody>
            <RosterGrid
              roster={roster}
              marks={v.marks}
              onChange={(m) => set('marks', m)}
              readOnly={!canEdit}
            />
          </CardBody>
        </Card>
        {(canEdit || passAround) && (
          <Card>
            <CardHeader title={t('training.passAround.title')} />
            <CardBody>
              <PassAroundPanel
                on={passAround}
                onToggle={(on) => {
                  setPassAround(on);
                  if (!on) setEfforts({});
                }}
                roster={roster}
                marks={v.marks}
                efforts={efforts}
                squadRpe={v.squadRpe}
                anchors={vocab.data?.rpeAnchors ?? []}
                onChange={setEfforts}
                disabled={!canEdit}
              />
            </CardBody>
          </Card>
        )}
        {canEdit && (
          <div className="sticky bottom-16 z-10 flex flex-wrap items-center gap-3 border-t border-line bg-surface py-3 md:bottom-0">
            <Button size="lg" loading={save.isPending} disabled={voicePending} onClick={() => save.mutate()}>
              {t('training.sessions.save')}
            </Button>
            {save.isError && (
              <p role="alert" className="text-sm text-danger">
                {stale ? t('training.sessions.stale') : (Object.values(errs)[0] ?? save.error.message)}
              </p>
            )}
          </div>
        )}
      </div>
      <div className="order-first flex flex-col gap-5 xl:order-none">
        {canEdit && (
          <Card>
            <CardBody>
              <VoicePanel
                onBusyChange={setVoicePending}
                loadingVocabulary={vocab.isLoading}
                squadId={squad.squadId}
                roster={roster}
                vocabulary={vocab.data}
                known={known}
                state={{
                  sessionDate: v.sessionDate,
                  startTime: v.startTime,
                  actualMinutes: v.actualMinutes,
                  squadRpe: v.squadRpe,
                  typeTags: v.typeTags,
                  marks: v.marks,
                }}
                onApply={(applied, _draft, schedule, confirmed) => {
                  recovery.changed();
                  setV((x) => ({ ...x, ...applied.state, ...schedule }));
                  confirm(confirmed);
                  setUsedVoice(true);
                }}
              />
            </CardBody>
          </Card>
        )}
        {session && <SessionSide session={session} />}
      </div>
    </div>
  );
}
