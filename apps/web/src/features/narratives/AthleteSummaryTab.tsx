import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Select } from '../../components/ui/fields';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { useLang } from '../registry/shared';
import { NarrativeCard, ReviewedLabel } from './NarrativeCard';

/**
 * The athlete's monthly summary (FR-NAR-01, 03). Reviewers draft, edit and approve versions; the athlete,
 * the guardian and other readers see only the latest approved text, labelled with its reviewer.
 */
export function AthleteSummaryTab({ athleteId }: { athleteId: string }) {
  const { t } = useTranslation();
  const { client, can } = useSession();
  const lang = useLang();
  const reviewer = can('narratives.approve') !== undefined;
  const qc = useQueryClient();
  const toast = useToast();
  const queryKey = ['narratives', 'athlete', athleteId] as const;
  const q = useQuery({ queryKey, queryFn: () => client.narratives.forAthlete(athleteId) });
  const [draftLang, setDraftLang] = useState<'en' | 'hi'>(lang);
  const draft = useMutation({
    mutationFn: () => client.narratives.draftAthlete(athleteId, { lang: draftLang }),
    onSuccess: () => qc.invalidateQueries({ queryKey }),
    onError: (e) => toast({ tone: 'error', message: e instanceof Error ? e.message : String(e) }),
  });

  if (q.isPending) return <Skeleton className="h-40" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const items = q.data;

  if (!reviewer) {
    const shown = items.find((n) => n.lang === lang) ?? items[0];
    return (
      <Card>
        <CardHeader title={t('narrative.ui.title')} />
        <CardBody>
          {shown ? (
            <div className="flex flex-col gap-2">
              <p className="whitespace-pre-wrap leading-relaxed" lang={shown.lang}>
                {shown.text}
              </p>
              <ReviewedLabel n={shown} />
            </div>
          ) : (
            <EmptyState>{t('narrative.ui.none')}</EmptyState>
          )}
        </CardBody>
      </Card>
    );
  }

  return (
    <section className="flex flex-col gap-4" aria-label={t('narrative.ui.title')}>
      <Card>
        <CardHeader
          title={t('narrative.ui.title')}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label={t('narrative.ui.language')}
                value={draftLang}
                onChange={(e) => setDraftLang(e.target.value as 'en' | 'hi')}
              >
                <option value="en">English</option>
                <option value="hi">हिन्दी</option>
              </Select>
              <Button icon={<Sparkles size={16} />} onClick={() => draft.mutate()} loading={draft.isPending}>
                {draft.isPending ? t('narrative.ui.drafting') : t('narrative.ui.draft')}
              </Button>
            </div>
          }
        />
        {!items.length && (
          <CardBody>
            <EmptyState>{t('narrative.ui.noneReviewer')}</EmptyState>
          </CardBody>
        )}
      </Card>
      {items.length > 0 && <h3 className="text-sm font-semibold">{t('narrative.ui.versions')}</h3>}
      {items.map((n) => (
        <NarrativeCard key={n.id} n={n} queryKey={queryKey} approvedToast={t('narrative.ui.approvedToast')} />
      ))}
    </section>
  );
}
