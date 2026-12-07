import { useEffect, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Download, Trash2 } from 'lucide-react';
import type { DashboardSummary, NodeLevel } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { Checkbox, Field, Input, Select } from '../../components/ui/fields';
import { Breadcrumbs } from '../../components/ui/misc';
import { Dialog } from '../../components/ui/overlays';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { useSession } from '../../lib/session';
import { pick, saveBytes, useLang } from '../registry/shared';
import { DistrictMap } from './DistrictMap';
import { KpiGrid } from './KpiGrid';
import { ChildrenSection, DeadlineSection, InstitutionSection, MixSection, TrendSection } from './Sections';
import { dashboardUrl, periodLabel, periodOptions } from './shared';

export interface DashboardTarget {
  level?: NodeLevel;
  id?: string;
  period?: string;
}

/**
 * A role dashboard (FR-DSH-01..08): the node and period come from the URL, so every view can be shared,
 * saved and drilled into. Without a node the server picks the user's own (a coach's first squad).
 */
export function DashboardView({ target, compact = false }: { target: DashboardTarget; compact?: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['dashboards', 'summary', target.level ?? null, target.id ?? null, target.period ?? null],
    queryFn: () => client.dashboards.summary(target),
  });
  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const s = q.data;
  const place = pick(lang, s.node.name, s.node.nameHi);
  const go = (period: string) => navigate(dashboardUrl(s.node.level, s.node.id, period));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <Breadcrumbs
            items={s.path.map((n, i) => ({
              label: pick(lang, n.name, n.nameHi),
              to: i < s.path.length - 1 ? dashboardUrl(n.level, n.id, s.period.key) : undefined,
            }))}
          />
          <p className="text-sm text-ink-muted">
            {t('dash.intro', { place })}{' '}
            {s.dataAsOf ? t('dash.dataAsOf', { date: fmtDate(s.dataAsOf) }) : t('dash.notComputed')}
          </p>
        </div>
        <Toolbar summary={s} onPeriod={go} compact={compact} />
      </div>
      <KpiGrid
        kpis={s.kpis}
        previousLabel={`${t('dash.period')}: ${periodLabel(s.period, lang, t)} · ${fmtDateTime(s.generatedAt)}`}
      />
      <ChildrenSection summary={s} />
      {!compact && (
        <>
          {s.map && <DistrictMap map={s.map} period={s.period.key} />}
          <InstitutionSection summary={s} />
          <TrendSection summary={s} />
          <DeadlineSection summary={s} />
          <MixSection summary={s} />
        </>
      )}
    </div>
  );
}

function Toolbar({
  summary,
  onPeriod,
  compact,
}: {
  summary: DashboardSummary;
  onPeriod: (p: string) => void;
  compact: boolean;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const toast = useToast();
  const selectId = useId();
  const [saving, setSaving] = useState(false);
  const options = useMemo(() => {
    const opts = periodOptions();
    return opts.some((p) => p.key === summary.period.key) ? opts : [summary.period, ...opts];
  }, [summary.period]);
  const exportTable = useMutation({
    mutationFn: async () => {
      const r = await client.dashboards.exports.request({
        dataset: 'dashboard',
        format: 'csv',
        filters: { level: summary.node.level, id: summary.node.id ?? undefined, period: summary.period.key },
        lang,
      });
      if (r.status === 'pending') return 'pending' as const;
      const bytes = await client.dashboards.exports.file(r.id);
      saveBytes(bytes, `dashboard-${summary.period.key}.csv`, 'text/csv');
      return 'ready' as const;
    },
    onSuccess: (r) =>
      toast({ message: t(r === 'pending' ? 'dash.export.pending' : 'dash.export.ready'), tone: 'success' }),
    onError: (e) => toast({ message: e instanceof Error ? e.message : String(e), tone: 'error' }),
  });

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <label htmlFor={selectId} className="text-xs font-medium text-ink-muted">
          {t('dash.period')}
        </label>
        <Select id={selectId} value={summary.period.key} onChange={(e) => onPeriod(e.target.value)}>
          <optgroup label={t('dash.month')}>
            {options
              .filter((p) => p.kind === 'month')
              .map((p) => (
                <option key={p.key} value={p.key}>
                  {periodLabel(p, lang, t)}
                </option>
              ))}
          </optgroup>
          <optgroup label={t('dash.quarter')}>
            {options
              .filter((p) => p.kind === 'quarter')
              .map((p) => (
                <option key={p.key} value={p.key}>
                  {periodLabel(p, lang, t)}
                </option>
              ))}
          </optgroup>
        </Select>
      </div>
      {!compact && (
        <>
          <Button
            variant="secondary"
            icon={<Bookmark aria-hidden className="size-4" />}
            onClick={() => setSaving(true)}
          >
            {t('dash.views.save')}
          </Button>
          {can('data.export') !== undefined && (
            <Button
              variant="secondary"
              icon={<Download aria-hidden className="size-4" />}
              loading={exportTable.isPending}
              onClick={() => exportTable.mutate()}
            >
              {t('dash.export.action')}
            </Button>
          )}
          <SaveViewDialog
            open={saving}
            onOpenChange={setSaving}
            path={dashboardUrl(summary.node.level, summary.node.id, summary.period.key)}
            suggested={`${pick(lang, summary.node.name, summary.node.nameHi)} · ${periodLabel(summary.period, lang, t)}`}
          />
        </>
      )}
    </div>
  );
}

function SaveViewDialog({
  open,
  onOpenChange,
  path,
  suggested,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  path: string;
  suggested: string;
}) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(suggested);
  const [isDefault, setDefault] = useState(false);
  useEffect(() => {
    if (open) setName(suggested);
  }, [open, suggested]);
  const save = useMutation({
    mutationFn: () => client.dashboards.savedViews.create({ name: name.trim(), path, isDefault }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['dashboards', 'views'] });
      toast({ message: t('dash.views.saved'), tone: 'success' });
      onOpenChange(false);
    },
    onError: (e) => toast({ message: e instanceof Error ? e.message : String(e), tone: 'error' }),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('dash.views.save')}
      size="sm"
      footer={
        <Button loading={save.isPending} disabled={!name.trim()} onClick={() => save.mutate()}>
          {t('dash.views.save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('dash.views.name')} required>
          {({ id }) => (
            <Input id={id} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
          )}
        </Field>
        <Checkbox checked={isDefault} onCheckedChange={setDefault} label={t('dash.views.makeDefault')} />
      </div>
    </Dialog>
  );
}

/** The user's saved dashboard views, to reopen or delete. */
export function SavedViews() {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const views = useQuery({
    queryKey: ['dashboards', 'views'],
    queryFn: () => client.dashboards.savedViews.list(),
  });
  const remove = useMutation({
    mutationFn: (id: string) => client.dashboards.savedViews.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['dashboards', 'views'] }),
  });
  const list = (views.data ?? []).filter((v) => v.path.startsWith('/dashboard'));
  return (
    <Card>
      <CardHeader title={t('dash.views.title')} />
      {list.length ? (
        <ul className="divide-y divide-line">
          {list.map((v) => (
            <li key={v.id} className="flex items-center justify-between gap-2 px-4 py-2 text-sm sm:px-5">
              <button
                type="button"
                className="min-w-0 truncate text-start text-action hover:underline"
                onClick={() => navigate(v.path)}
              >
                {v.name}
              </button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={t('dash.views.delete', { name: v.name })}
                icon={<Trash2 aria-hidden className="size-4" />}
                onClick={() => remove.mutate(v.id)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-4 py-3 text-sm text-ink-muted sm:px-5">{t('dash.views.none')}</p>
      )}
    </Card>
  );
}
