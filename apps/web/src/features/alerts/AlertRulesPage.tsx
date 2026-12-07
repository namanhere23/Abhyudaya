import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { AlertRule, AlertSimulation } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Field, Input, Switch } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';

type Params = AlertRule['params'];

/** Alert rules with precision per type, threshold changes and a what-if over the last quarter (FR-ALR-08). */
export function AlertRulesPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<AlertRule | null>(null);
  const q = useQuery({ queryKey: ['alerts', 'rules'], queryFn: () => client.alerts.rules.list() });
  const evaluate = useMutation({
    mutationFn: () => client.alerts.evaluate(),
    onSuccess: async (s) => {
      const opened = Object.values(s.types).reduce((n, x) => n + x.opened, 0);
      toast({ tone: 'success', message: t('alerts.rules.evaluated', { count: opened }) });
      await qc.invalidateQueries({ queryKey: ['alerts'] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('alerts.rules.title')}
        intro={t('alerts.rules.intro')}
        actions={
          can('analytics.run') !== undefined && (
            <Button variant="secondary" loading={evaluate.isPending} onClick={() => evaluate.mutate()}>
              {t('alerts.rules.evaluate')}
            </Button>
          )
        }
      />
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('table.empty', { defaultValue: '' })}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
          <table className="w-full text-sm">
            <thead className="bg-sunken text-xs text-ink-muted">
              <tr>
                {(['rule', 'owner', 'deadline', 'params', 'open', 'precision'] as const).map((k) => (
                  <th key={k} className="px-3 py-2 text-start font-medium">
                    {t(`alerts.rules.cols.${k}`)}
                  </th>
                ))}
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.map((r) => {
                const rated = r.useful + r.notUseful;
                return (
                  <tr key={r.type} data-rule={r.type}>
                    <td className="px-3 py-2">
                      <span className="font-medium text-ink">{pick(lang, r.nameEn, r.nameHi)}</span>
                      <span className="block text-xs text-ink-muted">
                        {`${t(`alerts.severity.${r.severity}`)} · v${r.version}${r.enabled ? '' : ` · ${t('common.no')}`}`}
                      </span>
                    </td>
                    <td className="px-3 py-2">{t(`roles.${r.ownerRole}`)}</td>
                    <td className="px-3 py-2 tabular">{t('alerts.rules.days', { count: r.deadlineDays })}</td>
                    <td className="px-3 py-2 text-xs tabular">
                      {Object.entries(r.params)
                        .map(([k, v]) => `${k} ${String(v)}`)
                        .join(', ')}
                    </td>
                    <td className="px-3 py-2 tabular">{r.open}</td>
                    <td className="px-3 py-2">
                      {r.precision === null
                        ? t('alerts.rules.noRatings')
                        : t('alerts.rules.precisionOf', {
                            percent: Math.round(r.precision * 100),
                            useful: r.useful,
                            total: rated,
                          })}
                    </td>
                    <td className="px-3 py-2 text-end">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>
                        {t('alerts.rules.edit')}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {editing && <RuleDialog rule={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function RuleDialog({ rule, onClose }: { rule: AlertRule; onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(rule.params).map(([k, v]) => [k, String(v)])),
  );
  const [enabled, setEnabled] = useState(rule.enabled);
  const [deadlineDays, setDeadline] = useState(String(rule.deadlineDays));
  const [sim, setSim] = useState<AlertSimulation | null>(null);
  const parsed = (): Params =>
    Object.fromEntries(
      Object.entries(params).map(([k, v]) => {
        const orig = rule.params[k];
        return [k, typeof orig === 'number' ? Number(v) : typeof orig === 'boolean' ? v === 'true' : v];
      }),
    );
  const valid =
    Object.entries(params).every(
      ([k, v]) => typeof rule.params[k] !== 'number' || (v !== '' && !Number.isNaN(Number(v))),
    ) &&
    Number.isInteger(Number(deadlineDays)) &&
    Number(deadlineDays) > 0;
  const simulate = useMutation({
    mutationFn: () => client.alerts.rules.simulate(rule.type, parsed()),
    onSuccess: setSim,
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const save = useMutation({
    mutationFn: () =>
      client.alerts.rules.update(rule.type, {
        params: parsed(),
        enabled,
        deadlineDays: Number(deadlineDays),
        version: rule.version,
      }),
    onSuccess: async (r) => {
      toast({ tone: 'success', message: t('alerts.rules.saved', { version: r.version }) });
      await qc.invalidateQueries({ queryKey: ['alerts', 'rules'] });
      onClose();
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const days = sim ? Math.round((Date.parse(sim.to) - Date.parse(sim.from)) / 86_400_000) : 0;
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title={t('alerts.rules.editTitle', { name: pick(lang, rule.nameEn, rule.nameHi) })}
      description={pick(lang, rule.definitionEn, rule.definitionHi)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="secondary"
            disabled={!valid}
            loading={simulate.isPending}
            onClick={() => simulate.mutate()}
          >
            {t('alerts.rules.simulate')}
          </Button>
          <Button disabled={!valid} loading={save.isPending} onClick={() => save.mutate()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.keys(params).map((k) => (
          <Field key={k} label={k}>
            {({ id }) => (
              <Input
                id={id}
                inputMode={typeof rule.params[k] === 'number' ? 'decimal' : undefined}
                value={params[k]}
                onChange={(e) => {
                  setParams({ ...params, [k]: e.target.value });
                  setSim(null);
                }}
              />
            )}
          </Field>
        ))}
        <Field label={t('alerts.rules.cols.deadline')}>
          {({ id }) => (
            <Input
              id={id}
              inputMode="numeric"
              value={deadlineDays}
              onChange={(e) => setDeadline(e.target.value)}
            />
          )}
        </Field>
        <div className="flex items-end pb-2">
          <Switch label={t('alerts.rules.cols.enabled')} checked={enabled} onCheckedChange={setEnabled} />
        </div>
        {sim && (
          <p role="status" className="text-sm text-ink sm:col-span-2">
            {t('alerts.rules.simulation', {
              days,
              proposed: sim.proposed.alerts,
              subjects: sim.proposed.subjects,
              current: sim.current.alerts,
            })}
          </p>
        )}
      </div>
    </Dialog>
  );
}
