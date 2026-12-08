import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { ApiError } from '@khel/api-client';
import { DataTable } from '../../components/data/DataTable';
import { FilterBar, useFilters, type FilterSpec } from '../../components/data/FilterBar';
import { Badge } from '../../components/ui/StatusChip';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/overlays';
import { Field, Input, Switch, Textarea } from '../../components/ui/fields';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../lib/session';
import { fmtDateTime } from '../../lib/format';

interface ConfigEntry {
  key: string;
  value: unknown;
  category: string;
  description: string | null;
  version: number;
  updatedAt: string;
}
interface ConfigChange {
  id: string;
  oldValue: unknown;
  newValue: unknown;
  reason: string;
  createdAt: string;
}

export const showValue = (v: unknown): string => (typeof v === 'string' ? v : JSON.stringify(v));

/** Admin console: every threshold, weight and rule (AGENTS.md "no hardcoding"), versioned with reasons. */
export function SettingsPage() {
  const { t } = useTranslation();
  const { client } = useSession();
  const [editing, setEditing] = useState<ConfigEntry | null>(null);
  const list = useQuery({ queryKey: ['config'], queryFn: () => client.get<ConfigEntry[]>('/admin/config') });

  const categories = useMemo(
    () => [...new Set((list.data ?? []).map((e) => e.category))].sort(),
    [list.data],
  );
  const specs: FilterSpec[] = [
    { key: 'q', label: t('settings.searchSettings'), type: 'search' },
    {
      key: 'category',
      label: t('admin.category'),
      type: 'select',
      options: categories.map((c) => ({ value: c, label: c })),
    },
  ];
  const f = useFilters(specs);
  const rows = useMemo(
    () =>
      (list.data ?? []).filter(
        (e) =>
          (!f.category || e.category === f.category) &&
          (!f.q || `${e.key} ${e.description ?? ''}`.toLowerCase().includes(f.q.toLowerCase())),
      ),
    [list.data, f.category, f.q],
  );

  const columns = useMemo<ColumnDef<ConfigEntry, unknown>[]>(
    () => [
      {
        accessorKey: 'key',
        header: t('admin.key'),
        enableHiding: false,
        cell: (c) => (
          <div className="py-1.5">
            <p className="font-medium">{c.row.original.key}</p>
            {c.row.original.description && (
              <p className="text-xs text-ink-muted">{c.row.original.description}</p>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'category',
        header: t('admin.category'),
        cell: (c) => <Badge>{String(c.getValue())}</Badge>,
      },
      {
        id: 'value',
        accessorFn: (e) => showValue(e.value),
        header: t('admin.value'),
        cell: (c) => (
          <code className="line-clamp-2 text-sm break-all" title={String(c.getValue())}>
            {String(c.getValue())}
          </code>
        ),
      },
      { accessorKey: 'version', header: t('admin.version'), meta: { numeric: true } },
      {
        accessorKey: 'updatedAt',
        header: t('admin.updated'),
        cell: (c) => <span className="whitespace-nowrap tabular">{fmtDateTime(String(c.getValue()))}</span>,
      },
    ],
    [t],
  );

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('admin.settingsTitle')}</h1>
        <p className="mt-1 max-w-[70ch] text-ink-muted">{t('admin.settingsIntro')}</p>
      </header>
      <FilterBar specs={specs} />
      {list.isPending ? (
        <Skeleton className="h-80" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          caption={t('admin.settingsTitle')}
          getRowId={(e) => e.key}
          onRowClick={setEditing}
          initialSorting={[{ id: 'key', desc: false }]}
        />
      )}
      {editing && <EditSetting entry={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EditSetting({ entry, onClose }: { entry: ConfigEntry; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const kind = typeof entry.value;
  const [draft, setDraft] = useState<string>(
    kind === 'string'
      ? (entry.value as string)
      : JSON.stringify(entry.value, null, kind === 'object' ? 2 : 0),
  );
  const [bool, setBool] = useState<boolean>(entry.value === true);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const history = useQuery({
    queryKey: ['config-history', entry.key],
    queryFn: () => client.get<ConfigChange[]>(`/admin/config/${encodeURIComponent(entry.key)}/history`),
  });

  const save = useMutation({
    mutationFn: (value: unknown) =>
      client.put<ConfigEntry>(`/admin/config/${encodeURIComponent(entry.key)}`, {
        value,
        reason: reason.trim(),
        expectedVersion: entry.version,
      }),
    onSuccess: async (updated) => {
      toast({
        message: t('settings.saved', { key: updated.key, version: updated.version }),
        tone: 'success',
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['config'] }),
        qc.invalidateQueries({ queryKey: ['config-history', entry.key] }),
      ]);
      onClose();
    },
    onError: (err) =>
      setError(
        err instanceof ApiError && err.status === 409
          ? t('settings.conflict')
          : err instanceof ApiError
            ? (err.problem?.detail ?? err.message)
            : t('errors.networkNotSaved'),
      ),
  });

  const submit = () => {
    setError(undefined);
    let value: unknown;
    if (kind === 'boolean') value = bool;
    else if (kind === 'string') value = draft;
    else {
      try {
        value = JSON.parse(draft);
      } catch {
        setError(t('settings.invalidJson'));
        return;
      }
    }
    save.mutate(value);
  };

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('settings.editTitle', { key: entry.key })}
      description={entry.description ?? undefined}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={save.isPending} disabled={reason.trim().length < 5} onClick={submit}>
            {t('settings.saveChange')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {kind === 'boolean' ? (
          <Switch checked={bool} onCheckedChange={setBool} label={t('admin.value')} />
        ) : (
          <Field label={t('admin.value')} error={error}>
            {({ id, describedBy, invalid }) =>
              kind === 'object' ? (
                <Textarea
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  rows={6}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  className="font-mono text-sm"
                />
              ) : (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid}
                  inputMode={kind === 'number' ? 'decimal' : undefined}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
              )
            }
          </Field>
        )}
        <Field label={t('settings.reason')} hint={t('settings.reasonHint')} required>
          {({ id, describedBy }) => (
            <Textarea
              id={id}
              aria-describedby={describedBy}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </Field>
        {kind === 'boolean' && error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <section>
          <h3 className="mb-2 text-sm font-semibold">{t('settings.history')}</h3>
          {history.data?.length ? (
            <ol className="flex flex-col gap-2 text-sm">
              {[...history.data]
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                .map((h) => (
                  <li key={h.id} className="rounded-[var(--radius-input)] bg-sunken px-3 py-2">
                    <p className="tabular">
                      <code>{showValue(h.oldValue)}</code> <span aria-hidden>→</span>{' '}
                      <code>{showValue(h.newValue)}</code>
                    </p>
                    <p className="text-xs text-ink-muted">
                      {fmtDateTime(h.createdAt)}. {h.reason}
                    </p>
                  </li>
                ))}
            </ol>
          ) : (
            <p className="text-sm text-ink-muted">
              {history.isPending ? t('common.loading') : t('settings.noHistory')}
            </p>
          )}
        </section>
      </div>
    </Dialog>
  );
}
