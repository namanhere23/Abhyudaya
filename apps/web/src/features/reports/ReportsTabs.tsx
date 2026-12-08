import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText } from 'lucide-react';
import type { ReportKind } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Input, Select } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { fmtDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { periodLabel, periodOptions } from '../dashboards/shared';
import { problemFields, saveBytes, useLang } from '../registry/shared';
import { KINDS, errText, kindOf } from './reports-shared';
import { SubjectPicker } from './SubjectPicker';

/** The user's own scope node, preselected when it matches the report's subject. */
function useOwnSubject(subject: string): string {
  const { me } = useSession();
  return me && me.position.scopeLevel === subject && me.position.scopeId ? me.position.scopeId : '';
}

function LanguageField({ value, onChange }: { value: 'en' | 'hi'; onChange: (v: 'en' | 'hi') => void }) {
  const { t } = useTranslation();
  return (
    <Field label={t('reportCentre.language')}>
      {({ id }) => (
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value as 'en' | 'hi')}>
          <option value="en">English</option>
          <option value="hi">हिन्दी</option>
        </Select>
      )}
    </Field>
  );
}

function KindField({
  value,
  onChange,
  kinds,
}: {
  value: ReportKind;
  onChange: (k: ReportKind) => void;
  kinds: typeof KINDS;
}) {
  const { t } = useTranslation();
  return (
    <Field label={t('reportCentre.kind')} required>
      {({ id }) => (
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value as ReportKind)}>
          {kinds.map((k) => (
            <option key={k.kind} value={k.kind}>
              {t(`reports.kind.${k.kind}`)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

export function GenerateTab() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [kind, setKind] = useState<ReportKind>('institution_monthly');
  const def = kindOf(kind);
  const own = useOwnSubject(def.subject);
  const [subjectId, setSubject] = useState(own);
  const [period, setPeriod] = useState('');
  const [reportLang, setLang] = useState<'en' | 'hi'>(lang);
  useEffect(() => {
    setSubject(own);
    setPeriod('');
  }, [kind, own]);
  const periods = useMemo(() => periodOptions().filter((p) => p.kind === def.period), [def.period]);
  const gen = useMutation({
    mutationFn: async () => {
      const r = await client.dashboards.reports.generate({
        kind,
        subjectId: def.subject === 'state' ? undefined : subjectId,
        period: period || undefined,
        lang: reportLang,
      });
      const bytes = await client.dashboards.reports.file(r.id);
      saveBytes(bytes, r.fileName, 'application/pdf');
      return r;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['reports'] });
      toast({ message: t('reportCentre.generated'), tone: 'success' });
    },
  });
  const errors = problemFields(gen.error);
  return (
    <Card className="mt-4">
      <CardBody className="flex max-w-xl flex-col gap-4">
        <KindField value={kind} onChange={setKind} kinds={KINDS} />
        <SubjectPicker level={def.subject} value={subjectId} onChange={setSubject} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('reportCentre.period')} hint={t('reportCentre.periodHint')} error={errors.period}>
            {({ id, describedBy }) => (
              <Select
                id={id}
                aria-describedby={describedBy}
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
              >
                <option value="">—</option>
                {periods.map((p) => (
                  <option key={p.key} value={p.key}>
                    {periodLabel(p, lang)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <LanguageField value={reportLang} onChange={setLang} />
        </div>
        {gen.isError && (
          <p role="alert" className="text-sm text-danger">
            {errors.subjectId ?? errText(gen.error)}
          </p>
        )}
        <Button
          className="self-start"
          icon={<FileText aria-hidden className="size-4" />}
          loading={gen.isPending}
          disabled={def.subject !== 'state' && !subjectId}
          onClick={() => gen.mutate()}
        >
          {t('reportCentre.generate')}
        </Button>
      </CardBody>
    </Card>
  );
}

export function MyReportsTab() {
  const { t } = useTranslation();
  const { client } = useSession();
  const toast = useToast();
  const q = useQuery({ queryKey: ['reports', 'list'], queryFn: () => client.dashboards.reports.list() });
  const download = useMutation({
    mutationFn: async (job: { id: string; kind: string; period: string }) =>
      saveBytes(
        await client.dashboards.reports.file(job.id),
        `${job.kind}-${job.period}.pdf`,
        'application/pdf',
      ),
    onError: (e) => toast({ message: errText(e), tone: 'error' }),
  });
  if (q.isPending) return <Skeleton className="mt-4 h-48" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data.length) return <EmptyState className="mt-4" title={t('reportCentre.noReports')} />;
  return (
    <div className="mt-4 grid gap-3">
      <ResultBreakdown
        title={t('pageHighlights.reportTypes')}
        labels={q.data.map((report) => t(`reports.kind.${report.kind}`))}
      />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{t('reportCentre.tabs.reports')}</caption>
            <thead>
              <tr className="border-b border-line text-left text-ink-muted">
                <th className="px-4 py-2 font-medium">{t('reportCentre.col.kind')}</th>
                <th className="px-2 py-2 font-medium">{t('reportCentre.col.subject')}</th>
                <th className="px-2 py-2 font-medium">{t('reportCentre.col.period')}</th>
                <th className="px-2 py-2 font-medium">{t('reportCentre.col.status')}</th>
                <th className="px-2 py-2 font-medium">{t('reportCentre.col.created')}</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r.id} className="border-b border-line">
                  <td className="px-4 py-2">
                    {t(`reports.kind.${r.kind}`)}
                    {r.scheduled && (
                      <Badge className="ms-2" tone="insight">
                        {t('reportCentre.scheduled')}
                      </Badge>
                    )}
                  </td>
                  <td className="px-2 py-2">{r.subjectName ?? '—'}</td>
                  <td className="px-2 py-2 tabular">{r.period}</td>
                  <td className="px-2 py-2">{t(`reportCentre.status.${r.status}`)}</td>
                  <td className="px-2 py-2 tabular">{fmtDateTime(r.createdAt)}</td>
                  <td className="px-4 py-2 text-right">
                    {r.status === 'ready' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Download aria-hidden className="size-4" />}
                        onClick={() => download.mutate(r)}
                      >
                        {t('reportCentre.download')}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export function SchedulesTab() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const schedulable = KINDS.filter((k) => k.schedulable);
  const [kind, setKind] = useState<ReportKind>(schedulable[0]!.kind);
  const def = kindOf(kind);
  const own = useOwnSubject(def.subject);
  const [subjectId, setSubject] = useState(own);
  const [recipients, setRecipients] = useState('');
  const [reportLang, setLang] = useState<'en' | 'hi'>(lang);
  useEffect(() => setSubject(own), [kind, own]);
  const q = useQuery({
    queryKey: ['reports', 'schedules'],
    queryFn: () => client.dashboards.reports.schedules(),
  });
  const add = useMutation({
    mutationFn: () =>
      client.dashboards.reports.schedule({
        kind,
        subjectId: def.subject === 'state' ? undefined : subjectId,
        lang: reportLang,
        recipients: recipients
          .split(/[,;\s]+/)
          .map((s) => s.trim())
          .filter(Boolean),
      }),
    onSuccess: async () => {
      setRecipients('');
      await qc.invalidateQueries({ queryKey: ['reports', 'schedules'] });
      toast({ message: t('reportCentre.schedule.saved'), tone: 'success' });
    },
  });
  const stop = useMutation({
    mutationFn: (id: string) => client.dashboards.reports.unschedule(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['reports', 'schedules'] });
      toast({ message: t('reportCentre.schedule.stopped'), tone: 'success' });
    },
  });
  const errors = problemFields(add.error);
  const recipientError = Object.entries(errors).find(([k]) => k.startsWith('recipients'))?.[1];
  return (
    <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title={t('reportCentre.schedule.add')} description={t('reportCentre.schedule.when')} />
        <CardBody className="flex flex-col gap-4">
          <KindField value={kind} onChange={setKind} kinds={schedulable} />
          <SubjectPicker level={def.subject} value={subjectId} onChange={setSubject} />
          <LanguageField value={reportLang} onChange={setLang} />
          <Field
            label={t('reportCentre.schedule.recipients')}
            hint={t('reportCentre.schedule.recipientsHint')}
            error={recipientError}
            required
          >
            {({ id, describedBy }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                type="text"
                inputMode="email"
                value={recipients}
                onChange={(e) => setRecipients(e.target.value)}
              />
            )}
          </Field>
          {add.isError && !recipientError && (
            <p role="alert" className="text-sm text-danger">
              {errors.subjectId ?? errText(add.error)}
            </p>
          )}
          <Button
            className="self-start"
            loading={add.isPending}
            disabled={!recipients.trim() || (def.subject !== 'state' && !subjectId)}
            onClick={() => add.mutate()}
          >
            {t('reportCentre.schedule.save')}
          </Button>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t('reportCentre.tabs.schedules')} />
        {q.data?.length ? (
          <ul className="divide-y divide-line">
            {q.data.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm sm:px-5"
              >
                <div className="min-w-0">
                  <p className="font-medium">{t(`reports.kind.${s.kind}`)}</p>
                  <p className="text-ink-muted">
                    {t(`reportCentre.schedule.frequency.${s.frequency}`)}: {s.recipients.join(', ')}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={stop.isPending && stop.variables === s.id}
                  onClick={() => stop.mutate(s.id)}
                >
                  {t('reportCentre.schedule.stop')}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-3 text-sm text-ink-muted sm:px-5">{t('reportCentre.schedule.none')}</p>
        )}
      </Card>
    </div>
  );
}
