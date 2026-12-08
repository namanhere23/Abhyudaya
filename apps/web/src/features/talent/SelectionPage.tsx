import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import type { Candidate, ComparedCandidate, SelectionDetail } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Checkbox, Switch } from '../../components/ui/fields';
import { Badge } from '../../components/ui/StatusChip';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';
import { AddPanelDialog, DecisionDialog } from './SelectionDialogs';
import { ContextLine, FlagBadges, fmt1, MakeupCard, saveBytes, SignalRange } from './shared';
import { StressTestPanel } from './stress-test/StressTestPanel';

/** One selection: candidate pool, masked comparison, decisions with reasons, make-up and the panel. */
export function SelectionPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { id = '' } = useParams();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [unmask, setUnmask] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [comparing, setComparing] = useState<string[] | null>(null);
  const [deciding, setDeciding] = useState<Candidate | null>(null);
  const [addingPanel, setAddingPanel] = useState(false);
  const [stressTest, setStressTest] = useState(false);
  const q = useQuery({
    queryKey: ['selections', id, unmask],
    queryFn: () => client.selections.get(id, unmask),
  });
  const mk = useQuery({
    queryKey: ['selections', id, 'makeup'],
    queryFn: () => client.selections.makeup(id),
    enabled: (q.data?.candidates.length ?? 0) > 0,
  });
  const done = (message: string) => async () => {
    toast({ tone: 'success', message });
    await qc.invalidateQueries({ queryKey: ['selections'] });
  };
  const pool = useMutation({
    mutationFn: () => client.selections.buildPool(id),
    onSuccess: async (r) => done(t('talent.selection.poolBuilt', { count: r.candidates }))(),
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const finalize = useMutation({
    mutationFn: () => client.selections.finalize(id),
    onSuccess: async (r) => done(t('talent.selection.finalized', { count: r.notified }))(),
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const s = q.data;
  const { min, max } = s.compareLimits;
  const open = s.status !== 'decided' && s.status !== 'closed';
  const undecided = s.candidates.filter((c) => !c.decision).length;
  const hasDecisions = s.candidates.length - undecided > 0;
  const toggle = (cid: string, on: boolean) =>
    setPicked((p) => (on ? (p.length < max ? [...p, cid] : p) : p.filter((x) => x !== cid)));
  const pdf = async (c: Candidate) => {
    try {
      saveBytes(
        await client.selections.evidencePdf(id, c.id, unmask),
        `evidence-${c.maskedCode}.pdf`,
        'application/pdf',
      );
    } catch (e) {
      toast({ tone: 'error', message: (e as Error).message });
    }
  };
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={pick(lang, s.name, s.nameHi)}
        intro={[
          pick(lang, s.sportName, s.sportNameHi),
          `${s.ageMin}–${s.ageMax}`,
          s.sex ? t(`sex.${s.sex}`) : t('talent.selections.anySex'),
          `${s.intake} ${t('talent.selections.intake')}`,
          s.closesOn ? fmtDate(s.closesOn) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={open ? 'action' : 'neutral'}>{t(`talent.selections.status.${s.status}`)}</Badge>
            <Button
              variant="secondary"
              aria-expanded={stressTest}
              aria-controls="selection-stress-test"
              onClick={() => setStressTest((shown) => !shown)}
            >
              {t(stressTest ? 'selectionReview.hide' : 'selectionReview.open')}
            </Button>
            {s.canManage && open && !hasDecisions && (
              <Button variant="secondary" loading={pool.isPending} onClick={() => pool.mutate()}>
                {s.candidates.length ? t('talent.selection.rebuildPool') : t('talent.selection.buildPool')}
              </Button>
            )}
            {s.canManage && open && s.candidates.length > 0 && (
              <Button loading={finalize.isPending} disabled={undecided > 0} onClick={() => finalize.mutate()}>
                {t('talent.selection.finalize')}
              </Button>
            )}
          </div>
        }
      />
      {stressTest && (
        <div id="selection-stress-test">
          <StressTestPanel selectionId={id} />
        </div>
      )}
      {s.panelExpiresAt && (
        <p className="text-sm text-ink-muted">
          {t('talent.selections.panelUntil', { date: fmtDate(s.panelExpiresAt) })}
        </p>
      )}
      {s.canManage && open && s.candidates.length > 0 && (
        <p className="text-sm text-ink-muted">
          {undecided > 0
            ? t('talent.selection.undecided', { count: undecided })
            : t('talent.selection.finalizeHint')}
        </p>
      )}
      <Card>
        <CardHeader
          title={t('talent.selection.candidates')}
          description={s.masked ? t('talent.selection.masked') : t('talent.selection.unmaskNote')}
          actions={
            <div className="flex flex-wrap items-center gap-3">
              {s.canManage && (
                <Switch
                  label={t('talent.selection.unmask')}
                  checked={unmask}
                  onCheckedChange={(v) => setUnmask(v)}
                />
              )}
              <Button
                size="sm"
                variant="secondary"
                disabled={picked.length < min || picked.length > max}
                onClick={() => setComparing(picked)}
              >
                {t('talent.selection.compare', { count: picked.length })}
              </Button>
            </div>
          }
        />
        <CardBody>
          {!s.candidates.length ? (
            <EmptyState>{t('talent.selections.empty')}</EmptyState>
          ) : (
            <>
              <p className="mb-2 text-xs text-ink-muted">{t('talent.selection.compareHint', { min, max })}</p>
              <CandidateTable
                s={s}
                picked={picked}
                onPick={toggle}
                onDecide={open ? setDeciding : undefined}
                onPdf={(c) => void pdf(c)}
              />
            </>
          )}
        </CardBody>
      </Card>
      {comparing && <CompareCard selectionId={id} ids={comparing} onClose={() => setComparing(null)} />}
      {mk.data && (
        <MakeupCard
          data={mk.data}
          note={mk.data.basis ? t(`talent.makeup.basis.${mk.data.basis}`, { intake: s.intake }) : undefined}
        />
      )}
      {s.canManage && <PanelCard s={s} onAdd={() => setAddingPanel(true)} />}
      {deciding && <DecisionDialog selectionId={id} candidate={deciding} onClose={() => setDeciding(null)} />}
      {addingPanel && <AddPanelDialog selectionId={id} onClose={() => setAddingPanel(false)} />}
    </div>
  );
}

function CandidateTable({
  s,
  picked,
  onPick,
  onDecide,
  onPdf,
}: {
  s: SelectionDetail;
  picked: string[];
  onPick: (id: string, on: boolean) => void;
  onDecide?: (c: Candidate) => void;
  onPdf: (c: Candidate) => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{t('talent.selection.candidates')}</caption>
        <thead className="text-xs text-ink-muted">
          <tr>
            <th className="px-2 py-2" />
            <th className="px-2 py-2 text-start font-medium">{t('talent.col.athlete')}</th>
            <th className="px-2 py-2 text-start font-medium">{t('talent.col.signal')}</th>
            <th className="px-2 py-2 text-start font-medium">{t('talent.col.context')}</th>
            <th className="px-2 py-2 text-start font-medium">{t('talent.selection.decision')}</th>
            <th className="px-2 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {s.candidates.map((c) => {
            const label = c.name ? pick(lang, c.name, c.nameHi) : c.maskedCode;
            return (
              <tr key={c.id} data-candidate={c.maskedCode}>
                <td className="px-2 py-2">
                  <Checkbox
                    label={<span className="sr-only">{label}</span>}
                    checked={picked.includes(c.id)}
                    onCheckedChange={(v) => onPick(c.id, v)}
                  />
                </td>
                <td className="px-2 py-2">
                  <span className="font-medium text-ink">{label}</span>
                  {c.name && <span className="ms-1 text-xs text-ink-muted">{`(${c.maskedCode})`}</span>}
                  <span className="block text-xs text-ink-muted">
                    {[
                      `${c.snapshot.age} · ${t(`sex.${c.snapshot.sex}`, { defaultValue: c.snapshot.sex })}`,
                      c.snapshot.districtName,
                      t(`talent.selection.source.${c.source}`),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <FlagBadges flags={c.snapshot.flags} />
                </td>
                <td className="px-2 py-2">
                  <SignalRange signal={c.snapshot.signal} lower={c.snapshot.lower} upper={c.snapshot.upper} />
                </td>
                <td className="px-2 py-2">
                  <ContextLine
                    quarter={c.snapshot.relativeAgeQuarter}
                    maturity={c.snapshot.maturityCategory}
                    trainingAge={c.snapshot.trainingAgeYears}
                  />
                </td>
                <td className="px-2 py-2">
                  {c.decision ? (
                    <>
                      <Badge tone={c.decision === 'selected' ? 'action' : 'neutral'}>
                        {t(`talent.decision.${c.decision}`)}
                      </Badge>
                      {c.decisionReason && (
                        <span className="block text-xs text-ink-muted">{c.decisionReason}</span>
                      )}
                    </>
                  ) : (
                    <span className="text-xs text-ink-muted">—</span>
                  )}
                </td>
                <td className="px-2 py-2">
                  <span className="flex justify-end gap-1">
                    {onDecide && (
                      <Button size="sm" variant="secondary" onClick={() => onDecide(c)}>
                        {t('talent.selection.decide')}
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => onPdf(c)}>
                      {t('talent.selection.evidencePdf')}
                    </Button>
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Side-by-side comparison: one column per candidate, the same rows for each (FR-TAL-04). */
function CompareCard({
  selectionId,
  ids,
  onClose,
}: {
  selectionId: string;
  ids: string[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const q = useQuery({
    queryKey: ['selections', selectionId, 'compare', ids],
    queryFn: () => client.selections.compare(selectionId, ids),
  });
  const rows: { label: string; value: (c: ComparedCandidate) => string }[] = q.data
    ? [
        { label: t('talent.col.signal'), value: (c) => fmt1(c.snapshot.signal) },
        {
          label: t('talent.col.interval'),
          value: (c) => `${fmt1(c.snapshot.lower)}–${fmt1(c.snapshot.upper)}`,
        },
        ...(['performance', 'progress', 'competition'] as const).map((k) => ({
          label: t(`talent.component.${k}`),
          value: (c: ComparedCandidate) => fmt1(c.snapshot.components[k]),
        })),
        ...[...new Set(q.data.flatMap((c) => Object.keys(c.snapshot.tests)))].sort().map((code) => ({
          label: code,
          value: (c: ComparedCandidate) =>
            c.snapshot.tests[code] === undefined ? '—' : `P${Math.round(c.snapshot.tests[code]!)}`,
        })),
        {
          label: t('talent.pdf.competition'),
          value: (c) =>
            c.snapshot.bestCompetitionPercentile === null
              ? '—'
              : `P${Math.round(c.snapshot.bestCompetitionPercentile)}`,
        },
        {
          label: t('talent.makeup.dimension.relativeAgeQuarter'),
          value: (c) => `Q${c.snapshot.relativeAgeQuarter}`,
        },
        {
          label: t('talent.makeup.dimension.maturity'),
          value: (c) =>
            c.snapshot.maturityCategory
              ? t(`analytics.maturity.${c.snapshot.maturityCategory}`, {
                  defaultValue: c.snapshot.maturityCategory,
                })
              : '—',
        },
        { label: t('talent.pdf.trainingAge'), value: (c) => fmt1(c.snapshot.trainingAgeYears) },
        ...[...new Set(q.data.flatMap((c) => Object.keys(c.trialScores)))].sort().map((code) => ({
          label: `${t('talent.selection.trialScores')}: ${code}`,
          value: (c: ComparedCandidate) => fmt1(c.trialScores[code]),
        })),
      ]
    : [];
  return (
    <Card>
      <CardHeader
        title={t('talent.selection.compareTitle')}
        actions={
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t('common.close')}
          </Button>
        }
      />
      <CardBody>
        {q.isPending ? (
          <Skeleton className="h-40" />
        ) : q.isError ? (
          <ErrorState error={q.error} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" aria-label={t('talent.selection.compareTitle')}>
              <thead>
                <tr>
                  <th className="px-2 py-2" />
                  {q.data.map((c) => (
                    <th key={c.id} scope="col" className="px-2 py-2 text-end font-semibold text-ink">
                      {c.maskedCode}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.label}>
                    <th scope="row" className="px-2 py-1.5 text-start text-xs font-normal text-ink-muted">
                      {r.label}
                    </th>
                    {q.data.map((c) => (
                      <td key={c.id} className="px-2 py-1.5 text-end tabular">
                        {r.value(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function PanelCard({ s, onAdd }: { s: SelectionDetail; onAdd: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const remove = useMutation({
    mutationFn: (memberId: string) => client.selections.removePanelMember(s.id, memberId),
    onSuccess: async () => {
      toast({ tone: 'success', message: t('talent.selection.panel.removed') });
      await qc.invalidateQueries({ queryKey: ['selections'] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  return (
    <Card>
      <CardHeader
        title={t('talent.selection.panel.title')}
        description={t('talent.selection.panel.hint')}
        actions={
          <Button size="sm" variant="secondary" onClick={onAdd}>
            {t('talent.selection.panel.add')}
          </Button>
        }
      />
      <CardBody>
        {!s.panel.length ? (
          <p className="text-sm text-ink-muted">{t('talent.selection.panel.empty')}</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {s.panel.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <span className="font-medium text-ink">{p.name}</span>
                  <span className="block text-xs text-ink-muted">
                    {p.active
                      ? t('talent.selection.panel.active', { date: fmtDate(p.expiresAt) })
                      : t('talent.selection.panel.expired')}
                  </span>
                </span>
                {p.active && (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={remove.isPending && remove.variables === p.id}
                    onClick={() => remove.mutate(p.id)}
                  >
                    {t('talent.selection.panel.remove')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
