import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { countWords } from '@khel/core';
import { ApiError, type Narrative } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { Field, Textarea } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';

/** The label every reader sees under approved text: who reviewed it, and whether AI drafted it (FR-NAR-03). */
export function ReviewedLabel({ n }: { n: Narrative }) {
  const { t } = useTranslation();
  const lang = useLang();
  if (n.status !== 'approved') return null;
  const params = {
    name: n.approvedBy ? pick(lang, n.approvedBy.name, n.approvedBy.nameHi) : '—',
    date: fmtDate(n.approvedAt),
  };
  return (
    <p className="text-xs text-ink-muted">
      {t(n.generator === 'llm' ? 'narrative.ui.aiLabel' : 'narrative.ui.templateLabel', params)}
    </p>
  );
}

const STATUS_TONE = { draft: 'action', approved: 'insight', rejected: 'neutral' } as const;
const STATUS_KEY = { draft: 'pending', approved: 'approved', rejected: 'rejected' } as const;

/**
 * One version of a narrative for a reviewer: the text, why the template replaced the AI draft if it did,
 * wording edits within the word limit, and approve or reject.
 */
export function NarrativeCard({
  n,
  queryKey,
  approvedToast,
}: {
  n: Narrative;
  queryKey: readonly unknown[];
  approvedToast: string;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(n.text);
  const [showDraft, setShowDraft] = useState(false);
  const maxWords = n.maxWords;
  const words = countWords(text);
  const tooLong = words > maxWords;
  const done = () => qc.invalidateQueries({ queryKey });
  const fail = (e: unknown) =>
    toast({ tone: 'error', message: e instanceof ApiError || e instanceof Error ? e.message : String(e) });

  const save = useMutation({
    mutationFn: () => client.narratives.edit(n.id, text),
    onSuccess: async () => {
      setEditing(false);
      toast({ tone: 'success', message: t('narrative.ui.savedToast') });
      await done();
    },
    onError: fail,
  });
  const decide = useMutation({
    mutationFn: (decision: 'approve' | 'reject') =>
      client.narratives.decide(n.id, { decision, ...(editing ? { text } : {}) }),
    onSuccess: async (_, decision) => {
      setEditing(false);
      toast({
        tone: 'success',
        message: decision === 'approve' ? approvedToast : t('narrative.ui.rejectedToast'),
      });
      await done();
    },
    onError: fail,
  });

  return (
    <Card>
      <CardBody className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={STATUS_TONE[n.status]}>{t(`narrative.ui.${STATUS_KEY[n.status]}`)}</Badge>
          <Badge>
            {t(n.generator === 'llm' ? 'narrative.ui.generatorLlm' : 'narrative.ui.generatorTemplate')}
          </Badge>
          {n.edited && <Badge>{t('narrative.ui.edited')}</Badge>}
          <span className="text-xs text-ink-muted">
            {n.lang.toUpperCase()} · {n.period} · {fmtDate(n.createdAt)}
          </span>
        </div>
        {n.fallback && (
          <p className="rounded-md bg-surface-sunken p-2 text-sm text-ink-muted" role="note">
            {n.fallback === 'ungrounded' && n.unsupported.length
              ? t('narrative.ui.unsupported', { numbers: n.unsupported.join(', ') })
              : t(`narrative.ui.fallback.${n.fallback}`)}
          </p>
        )}
        {editing ? (
          <Field
            label={t('narrative.ui.edit')}
            hint={t('narrative.ui.words', { count: words, max: maxWords })}
            error={tooLong ? t('narrative.ui.tooLong', { max: maxWords }) : undefined}
          >
            {({ id, describedBy }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            )}
          </Field>
        ) : (
          <p className="whitespace-pre-wrap text-sm leading-relaxed" lang={n.lang}>
            {n.text}
          </p>
        )}
        <ReviewedLabel n={n} />
        {n.edited && n.draftText && (
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowDraft((v) => !v)}
              aria-expanded={showDraft}
            >
              {t('narrative.ui.showDraft')}
            </Button>
            {showDraft && (
              <p className="mt-1 whitespace-pre-wrap text-sm text-ink-muted" lang={n.lang}>
                {n.draftText}
              </p>
            )}
          </div>
        )}
        {n.status === 'draft' && (
          <div className="flex flex-wrap gap-2">
            {editing ? (
              <Button
                variant="secondary"
                onClick={() => save.mutate()}
                loading={save.isPending}
                disabled={tooLong}
              >
                {t('narrative.ui.saveEdit')}
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                {t('narrative.ui.edit')}
              </Button>
            )}
            <Button
              onClick={() => decide.mutate('approve')}
              loading={decide.isPending && decide.variables === 'approve'}
              disabled={tooLong}
            >
              {t('narrative.ui.approve')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => decide.mutate('reject')}
              loading={decide.isPending && decide.variables === 'reject'}
            >
              {t('narrative.ui.reject')}
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
