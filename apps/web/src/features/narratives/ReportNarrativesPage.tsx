import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import type { ReportNarrativeKind } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { Field, Input, Select } from '../../components/ui/fields';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang, useLookups } from '../registry/shared';
import { SubjectPicker } from '../reports/SubjectPicker';
import { NarrativeCard } from './NarrativeCard';

/**
 * The narrative section of institution and district monthly reports (FR-NAR-02): draft from the month's
 * dashboard figures, review, approve. The approved text opens that month's report PDF.
 */
export function ReportNarrativesPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, me } = useSession();
  const lookups = useLookups();
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const own = me?.position;
  const defaultKind: ReportNarrativeKind =
    own?.scopeLevel === 'district' ? 'district_report' : 'institution_report';
  const kind = (params.get('kind') as ReportNarrativeKind | null) ?? defaultKind;
  const ownId = (kind === 'district_report') === (own?.scopeLevel === 'district') ? (own?.scopeId ?? '') : '';
  const subjectId = params.get('subjectId') ?? ownId;
  const period = params.get('period') ?? '';
  const [draftLang, setDraftLang] = useState<'en' | 'hi'>(lang);
  const set = (k: string, v: string) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      if (v) next.set(k, v);
      else next.delete(k);
      return next;
    });

  const queryKey = ['narratives', 'report', kind, subjectId, period] as const;
  const q = useQuery({
    queryKey,
    enabled: !!subjectId,
    queryFn: () => client.narratives.forReport({ kind, subjectId, period: period || undefined }),
  });
  const draft = useMutation({
    mutationFn: () =>
      client.narratives.draftReport({ kind, subjectId, lang: draftLang, period: period || undefined }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['narratives', 'report', kind, subjectId] }),
    onError: (e) => toast({ tone: 'error', message: e instanceof Error ? e.message : String(e) }),
  });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('narrative.ui.reportTitle')} intro={t('narrative.ui.reportIntro')} />
      <Card>
        <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t('narrative.ui.subject')}>
            {({ id }) => (
              <Select
                id={id}
                value={kind}
                onChange={(e) => setParams({ kind: e.target.value }, { replace: true })}
              >
                <option value="institution_report">{t('narrative.ui.institution')}</option>
                <option value="district_report">{t('narrative.ui.district')}</option>
              </Select>
            )}
          </Field>
          {kind === 'institution_report' ? (
            <SubjectPicker level="institution" value={subjectId} onChange={(v) => set('subjectId', v)} />
          ) : (
            <Field label={t('narrative.ui.district')}>
              {({ id }) => (
                <Select id={id} value={subjectId} onChange={(e) => set('subjectId', e.target.value)}>
                  <option value="">—</option>
                  {(lookups.data?.districts ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {pick(lang, d.name, d.nameHi)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          <Field label={t('narrative.ui.period')}>
            {({ id }) => (
              <Input id={id} type="month" value={period} onChange={(e) => set('period', e.target.value)} />
            )}
          </Field>
          <div className="flex items-end gap-2">
            <Select
              aria-label={t('narrative.ui.language')}
              value={draftLang}
              onChange={(e) => setDraftLang(e.target.value as 'en' | 'hi')}
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
            </Select>
            <Button
              icon={<Sparkles size={16} />}
              disabled={!subjectId}
              onClick={() => draft.mutate()}
              loading={draft.isPending}
            >
              {draft.isPending ? t('narrative.ui.drafting') : t('narrative.ui.draft')}
            </Button>
          </div>
        </CardBody>
      </Card>
      {subjectId &&
        (q.isPending ? (
          <Skeleton className="h-40" />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : q.data.length ? (
          q.data.map((n) => (
            <NarrativeCard
              key={n.id}
              n={n}
              queryKey={['narratives', 'report', kind, subjectId]}
              approvedToast={t('narrative.ui.approvedReportToast')}
            />
          ))
        ) : (
          <EmptyState>{t('narrative.ui.noneReviewer')}</EmptyState>
        ))}
    </div>
  );
}
