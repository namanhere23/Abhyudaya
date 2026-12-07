import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { ApiError, type MasterEntity, type MasterField, type MasterTable } from '@khel/api-client';
import { DataTable } from '../../components/data/DataTable';
import { Button } from '../../components/ui/Button';
import { Checkbox, Field, Input, Select, Textarea } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../lib/session';
import { PageHeader } from '../registry/shared';
import { WeightsEditor } from './WeightsEditor';

type Row = MasterTable['rows'][number];

/** Master data (FR-ADM-02): one generic editor for every reference table, driven by the server's field list. */
export function MasterDataPage() {
  const { t } = useTranslation();
  const { client } = useSession();
  const [entity, setEntity] = useState<MasterEntity>('sports');
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const catalogue = useQuery({
    queryKey: ['admin', 'master'],
    queryFn: () => client.admin.master.catalogue(),
  });
  const table = useQuery({
    queryKey: ['admin', 'master', entity],
    queryFn: () => client.admin.master.table(entity),
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('masterData.title')} intro={t('masterData.intro')} />
      <Field label={t('masterData.title')} className="max-w-sm">
        {({ id }) => (
          <Select
            id={id}
            value={entity}
            onChange={(e) => {
              setEntity(e.target.value as MasterEntity);
              setEditing(null);
            }}
          >
            {(catalogue.data ?? []).map((c) => (
              <option key={c.key} value={c.key}>
                {t(`masterData.entity.${c.key}`)} ({t('masterData.rows', { count: c.rows })})
              </option>
            ))}
          </Select>
        )}
      </Field>
      {table.isPending ? (
        <Skeleton className="h-80" />
      ) : table.isError ? (
        <ErrorState error={table.error} onRetry={() => void table.refetch()} />
      ) : table.data.readOnly ? (
        <WeightsEditor key={table.data.key} table={table.data} />
      ) : (
        <EntityTable table={table.data} onEdit={setEditing} />
      )}
      {editing && table.data && !table.data.readOnly && (
        <RowDialog
          table={table.data}
          row={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

export function showCell(f: MasterField, v: unknown, table: MasterTable, t: (k: string) => string): string {
  if (v === null || v === undefined || v === '') return t('masterData.none');
  if (f.type === 'bool') return t(v ? 'masterData.yes' : 'masterData.no');
  if (f.type === 'json') return JSON.stringify(v);
  if (f.ref) return table.refs[f.ref]?.find((o) => o.id === v)?.label ?? String(v);
  return String(v);
}

function EntityTable({ table, onEdit }: { table: MasterTable; onEdit: (r: Row | 'new') => void }) {
  const { t } = useTranslation();
  const columns = useMemo<ColumnDef<Row, unknown>[]>(
    () =>
      table.fields.map((f) => ({
        id: f.name,
        accessorFn: (r: Row) => r[f.name],
        header: f.name,
        cell: (c) => (
          <span className="line-clamp-2 max-w-[32ch] break-all">{showCell(f, c.getValue(), table, t)}</span>
        ),
      })),
    [table, t],
  );
  return (
    <DataTable
      data={table.rows}
      columns={columns}
      caption={t(`masterData.entity.${table.key}`)}
      getRowId={(r) => r.id}
      onRowClick={onEdit}
      initialHidden={table.fields.slice(7).map((f) => f.name)}
      toolbar={
        <Button size="sm" onClick={() => onEdit('new')}>
          {t('masterData.add')}
        </Button>
      }
    />
  );
}

const initial = (f: MasterField, v: unknown): string | boolean => {
  if (f.type === 'bool') return v === true;
  if (v === null || v === undefined) return '';
  return f.type === 'json' ? JSON.stringify(v, null, 2) : String(v);
};

/** Turns the form's text back into typed values; returns the field names that do not parse. */
export function toValues(fields: MasterField[], draft: Record<string, string | boolean>) {
  const values: Record<string, unknown> = {};
  const bad: string[] = [];
  for (const f of fields) {
    const raw = draft[f.name];
    if (f.type === 'bool') {
      values[f.name] = raw === true;
      continue;
    }
    const s = String(raw ?? '').trim();
    if (s === '') {
      // Left empty: cleared where the column allows it, otherwise the stored value or default stays.
      if (f.nullable) values[f.name] = null;
      continue;
    }
    if (f.type === 'int' || f.type === 'number') {
      const n = Number(s);
      if (!Number.isFinite(n) || (f.type === 'int' && !Number.isInteger(n))) bad.push(f.name);
      else values[f.name] = n;
    } else if (f.type === 'json') {
      try {
        values[f.name] = JSON.parse(s);
      } catch {
        bad.push(f.name);
      }
    } else values[f.name] = s;
  }
  return { values, bad };
}

function RowDialog({ table, row, onClose }: { table: MasterTable; row: Row | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const shown = table.fields.filter((f) => f.editable && (row === null || !f.immutable));
  const [draft, setDraft] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(shown.map((f) => [f.name, initial(f, row?.[f.name])])),
  );
  const [reason, setReason] = useState('');
  const [bad, setBad] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: (values: Record<string, unknown>) =>
      row
        ? client.admin.master.update(table.key, row.id, values, reason.trim())
        : client.admin.master.create(table.key, values, reason.trim()),
    onSuccess: async () => {
      toast({ message: t('masterData.saved'), tone: 'success' });
      await qc.invalidateQueries({ queryKey: ['admin', 'master'] });
      onClose();
    },
    onError: (err) =>
      setError(err instanceof ApiError ? (err.problem?.detail ?? err.message) : t('errors.networkNotSaved')),
  });
  const missing = shown.some((f) => f.required && f.type !== 'bool' && !String(draft[f.name] ?? '').trim());

  const submit = () => {
    setError(undefined);
    const r = toValues(shown, draft);
    setBad(r.bad);
    if (!r.bad.length) save.mutate(r.values);
  };

  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => !o && onClose()}
      title={row ? t('masterData.editRow') : t('masterData.add')}
      description={
        table.effectiveDated ? t('masterData.effectiveDated') : t(`masterData.entity.${table.key}`)
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={save.isPending} disabled={missing || reason.trim().length < 5} onClick={submit}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {shown.map((f) => (
          <FieldInput
            key={f.name}
            f={f}
            table={table}
            value={draft[f.name] ?? ''}
            invalid={bad.includes(f.name)}
            onChange={(v) => setDraft((d) => ({ ...d, [f.name]: v }))}
          />
        ))}
        <Field
          label={t('masterData.reason')}
          hint={t('masterData.reasonHint')}
          error={error}
          required
          className="sm:col-span-2"
        >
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
      </div>
    </Dialog>
  );
}

function FieldInput({
  f,
  table,
  value,
  invalid,
  onChange,
}: {
  f: MasterField;
  table: MasterTable;
  value: string | boolean;
  invalid: boolean;
  onChange: (v: string | boolean) => void;
}) {
  const { t } = useTranslation();
  if (f.type === 'bool')
    return <Checkbox checked={value === true} onCheckedChange={onChange} label={f.name} />;
  const error = invalid
    ? f.type === 'json'
      ? t('masterData.invalidJson')
      : t('errors.validation')
    : undefined;
  return (
    <Field
      label={f.name}
      required={f.required}
      error={error}
      hint={f.immutable ? t('masterData.immutable') : undefined}
      className={f.type === 'json' ? 'sm:col-span-2' : undefined}
    >
      {({ id, describedBy, invalid: inv }) => {
        const common = { id, 'aria-describedby': describedBy, 'aria-invalid': inv };
        if (f.type === 'json')
          return (
            <Textarea
              {...common}
              rows={5}
              className="font-mono text-sm"
              value={String(value)}
              onChange={(e) => onChange(e.target.value)}
            />
          );
        if (f.type === 'enum' || f.ref) {
          const opts = f.ref
            ? (table.refs[f.ref] ?? []).map((o) => ({ value: o.id, label: o.label }))
            : (f.options ?? []).map((o) => ({ value: o, label: o }));
          return (
            <Select {...common} value={String(value)} onChange={(e) => onChange(e.target.value)}>
              <option value="" />
              {opts.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          );
        }
        return (
          <Input
            {...common}
            type={f.type === 'date' ? 'date' : 'text'}
            inputMode={f.type === 'int' || f.type === 'number' ? 'decimal' : undefined}
            value={String(value)}
            onChange={(e) => onChange(e.target.value)}
          />
        );
      }}
    </Field>
  );
}
