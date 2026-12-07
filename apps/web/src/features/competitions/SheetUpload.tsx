import { useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { EVIDENCE_MAX_BYTES } from '@khel/core';
import type { CompetitionDetail } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { useToast } from '../../components/ui/Toast';
import { ErrorState } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField } from '../registry/form';
import { fileToBase64, pick, useLang } from '../registry/shared';
import { useSportEvents } from './shared';

const SHEET_TYPES = 'image/jpeg,image/png,image/webp,application/pdf,text/csv,text/plain,.csv';

/** Upload a result sheet (FR-CMP-04); its rows open for review, nothing is saved as a result yet. */
export function SheetUpload({ competition: c }: { competition: CompetitionDetail }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const events = useSportEvents(c.sportId);
  const file = useRef<HTMLInputElement>(null);
  const [eventId, setEventId] = useState('');
  const [ageCategory, setAgeCategory] = useState('');
  const uploads = useQuery({
    queryKey: ['competitions', 'extractions', c.id],
    queryFn: () => client.competitions.extractions.list(c.id),
  });
  const read = useMutation({
    mutationFn: async (f: File) =>
      client.competitions.extractions.upload(c.id, {
        fileName: f.name,
        mimeType: f.type || (f.name.toLowerCase().endsWith('.csv') ? 'text/csv' : 'text/plain'),
        dataBase64: await fileToBase64(f),
        eventId: eventId || null,
        ageCategory: ageCategory || null,
      }),
    onSuccess: (job) => {
      if (job.status === 'failed')
        toast({ tone: 'error', message: t('competition.extraction.failed', { error: job.error }) });
      else void navigate(`/competitions/${c.id}/extractions/${job.id}`);
    },
  });
  return (
    <Card>
      <CardHeader title={t('competition.results.upload')} description={t('competition.extraction.intro')} />
      <CardBody className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <SelectField
            className="w-56"
            label={t('competition.extraction.event')}
            value={eventId}
            placeholder=" "
            onChange={setEventId}
            options={(events.data ?? []).map((e) => ({ value: e.id, label: pick(lang, e.name, e.nameHi) }))}
          />
          {c.ageCategories.length > 0 && (
            <SelectField
              className="w-40"
              label={t('competition.extraction.ageCategory')}
              value={ageCategory}
              placeholder=" "
              onChange={setAgeCategory}
              options={c.ageCategories.map((a) => ({ value: a, label: a }))}
            />
          )}
          <Button loading={read.isPending} onClick={() => file.current?.click()}>
            {read.isPending ? t('competition.extraction.reading') : t('competition.extraction.read')}
          </Button>
          <input
            ref={file}
            type="file"
            accept={SHEET_TYPES}
            className="sr-only"
            tabIndex={-1}
            aria-label={t('competition.extraction.file')}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              if (f.size > EVIDENCE_MAX_BYTES)
                toast({ tone: 'error', message: t('assessment.verify.tooLarge') });
              else read.mutate(f);
            }}
          />
        </div>
        {read.isError && <ErrorState error={read.error} />}
        {!!uploads.data?.length && (
          <section aria-labelledby="uploads-title">
            <h3 id="uploads-title" className="text-sm font-semibold">
              {t('competition.extraction.uploads')}
            </h3>
            <ul className="mt-1 divide-y divide-line text-sm">
              {uploads.data.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span>
                    {u.fileName} <span className="text-xs text-ink-muted">{fmtDate(u.createdAt)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-ink-muted">
                      {t(`competition.extraction.jobStatus.${u.status}`)}
                    </span>
                    {u.status === 'reviewing' && (
                      <Link className="underline" to={`/competitions/${c.id}/extractions/${u.id}`}>
                        {t('competition.extraction.open')}
                      </Link>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardBody>
    </Card>
  );
}
