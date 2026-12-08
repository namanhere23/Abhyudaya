import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation } from '@tanstack/react-query';
import { ApiError, type VideoCaptureInput, type VideoRecord, type VideoSetup } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Checkbox, Field, Input, Select } from '../../components/ui/fields';
import { useSession } from '../../lib/session';
import { errorMessage, readBase64, testLabel } from './shared';

const REASONS = ['verification', 'sample', 'review'] as const;
const MIME = ['video/mp4', 'video/webm', 'video/quicktime'] as const;

/**
 * Starts a measurement: the test, the video's frame rate and the file. The server checks consent and the
 * frame rate before anything else happens; the file is uploaded only when the reviewer chooses to keep it.
 */
export function CaptureForm({
  athleteId,
  setup,
  initialTestCode,
  onCreated,
  onCancel,
}: {
  athleteId: string;
  setup: VideoSetup;
  initialTestCode?: string;
  onCreated: (video: VideoRecord, file: File) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const tests = Object.keys(setup.analysis);
  const initialKind = initialTestCode && setup.analysis[initialTestCode]?.kind;
  const [testCode, setTestCode] = useState(initialKind && initialTestCode ? initialTestCode : '');
  const kind = setup.analysis[testCode]?.kind;
  const minFps = kind ? (setup.minFps[kind] ?? 0) : 0;
  const [fps, setFps] = useState(initialKind ? String(setup.minFps[initialKind] ?? '') : '');
  const [file, setFile] = useState<File | null>(null);
  const [keep, setKeep] = useState(false);
  const [reason, setReason] = useState<(typeof REASONS)[number]>('verification');

  const create = useMutation({
    mutationFn: async () => {
      const body: VideoCaptureInput = { testCode, frameRate: Number(fps) };
      if (keep && file) {
        const mimeType = (MIME as readonly string[]).includes(file.type)
          ? (file.type as (typeof MIME)[number])
          : 'video/mp4';
        body.uploadReason = reason;
        body.upload = { fileName: file.name, mimeType, dataBase64: await readBase64(file) };
      }
      return client.video.capture(athleteId, body);
    },
    onSuccess: (v) => file && onCreated(v, file),
  });
  const error = create.error instanceof ApiError ? errorMessage(t, create.error) : null;

  return (
    <form
      className="grid gap-x-6 gap-y-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (file && kind && Number(fps) >= minFps) create.mutate();
      }}
    >
      <Field label={t('video.test')} required>
        {({ id }) => (
          <Select
            id={id}
            value={testCode}
            onChange={(e) => {
              setTestCode(e.target.value);
              const k = setup.analysis[e.target.value]?.kind;
              if (k) setFps(String(setup.minFps[k] ?? fps));
            }}
          >
            <option value="" disabled>
              {t('video.chooseTest')}
            </option>
            {tests.map((c) => (
              <option key={c} value={c}>
                {testLabel(t, c, setup)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field
        label={t('video.fps')}
        hint={minFps > 0 ? t('video.fpsHint', { min: minFps }) : undefined}
        required
      >
        {({ id, describedBy }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            type="number"
            min={minFps || 1}
            step="any"
            value={fps}
            onChange={(e) => setFps(e.target.value)}
          />
        )}
      </Field>
      <Field label={t('video.file')} required className="sm:col-span-2">
        {({ id }) => (
          <>
            <input
              id={id}
              type="file"
              autoFocus={!!initialKind}
              accept="video/*"
              className={`w-full min-w-0 rounded-[var(--radius-input)] text-ink-muted file:me-3 file:h-10 file:cursor-pointer file:rounded-[var(--radius-input)] file:border file:border-line-input file:bg-surface file:px-4 file:text-sm file:font-medium file:text-ink hover:file:bg-sunken ${file ? 'text-[0px]' : 'text-sm'}`}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            {file && (
              <span aria-hidden="true" className="text-sm text-ink-muted [overflow-wrap:anywhere]">
                {file.name}
              </span>
            )}
          </>
        )}
      </Field>
      {testCode === 'PUSH_UPS' && (
        <p className="text-sm text-ink-muted sm:col-span-2">{t('video.form.record')}</p>
      )}
      <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
        <Checkbox checked={keep} onCheckedChange={setKeep} label={t('video.keep')} />
        {keep && (
          <Select
            aria-label={t('video.keepReason')}
            value={reason}
            onChange={(e) => setReason(e.target.value as (typeof REASONS)[number])}
          >
            {REASONS.map((r) => (
              <option key={r} value={r}>
                {t(`video.reason.${r}`)}
              </option>
            ))}
          </Select>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4 sm:col-span-2">
        <Button type="submit" disabled={!file || !kind || Number(fps) < minFps} loading={create.isPending}>
          {t('video.start')}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={create.isPending}>
          {t('common.cancel')}
        </Button>
      </div>
    </form>
  );
}
