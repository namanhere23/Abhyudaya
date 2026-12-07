import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { checkWeights } from '@khel/core';
import { ApiError, type MasterTable } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Field, Input, Select, Textarea } from '../../components/ui/fields';
import { useToast } from '../../components/ui/Toast';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';

interface Row {
  testCode: string;
  weight: string;
}

const groupKey = (metric: string, sport: string | null) => `${metric}|${sport ?? ''}`;

/**
 * Edits the tests behind one metric (for one sport or all) and their weights. The total is checked as the
 * user types with the same rule the server applies (`checkWeights`), so a set that does not add up to 1
 * cannot be sent (FR-ADM-02).
 */
export function WeightsEditor({ table }: { table: MasterTable }) {
  const { t } = useTranslation();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const current = useMemo(() => table.rows.filter((r) => r.validTo === null), [table.rows]);
  const groups = useMemo(() => {
    const m = new Map<string, { metric: string; sport: string | null; rows: Row[] }>();
    for (const r of current) {
      const k = groupKey(String(r.metricCode), (r.sportCode as string | null) ?? null);
      const g = m.get(k) ?? {
        metric: String(r.metricCode),
        sport: (r.sportCode as string | null) ?? null,
        rows: [],
      };
      g.rows.push({ testCode: String(r.testCode), weight: String(r.weight) });
      m.set(k, g);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [current]);
  const [selected, setSelected] = useState(groups[0]?.[0] ?? '');
  const group = groups.find(([k]) => k === selected)?.[1];
  const [rows, setRows] = useState<Row[]>(group?.rows ?? []);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();

  const weights = rows.map((r) => Number(r.weight));
  const numeric = rows.every((r) => r.weight.trim() !== '' && Number.isFinite(Number(r.weight)));
  const check = checkWeights(numeric ? weights : []);
  const valid = numeric && check.ok && rows.every((r) => r.testCode.trim());

  const save = useMutation({
    mutationFn: () =>
      client.admin.master.setWeights({
        metricCode: group!.metric,
        sportCode: group!.sport,
        weights: rows.map((r) => ({ testCode: r.testCode.trim(), weight: Number(r.weight) })),
        reason: reason.trim(),
      }),
    onSuccess: async (res) => {
      toast({ message: t('masterData.weights.saved', { date: fmtDate(res.validFrom) }), tone: 'success' });
      setReason('');
      await qc.invalidateQueries({ queryKey: ['admin', 'master'] });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? (err.problem?.detail ?? err.message) : t('errors.networkNotSaved')),
  });

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Card>
      <CardHeader title={t('masterData.weights.title')} description={t('masterData.weights.intro')} />
      <CardBody className="flex flex-col gap-4">
        <Field label={t('masterData.weights.metric')}>
          {({ id }) => (
            <Select
              id={id}
              value={selected}
              onChange={(e) => {
                setSelected(e.target.value);
                setRows(groups.find(([k]) => k === e.target.value)?.[1].rows ?? []);
                setError(undefined);
              }}
            >
              {groups.map(([k, g]) => (
                <option key={k} value={k}>
                  {g.metric} · {g.sport ?? t('masterData.weights.allSports')}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <table className="w-full text-sm">
          <caption className="sr-only">{t('masterData.weights.title')}</caption>
          <thead>
            <tr className="text-start text-ink-muted">
              <th className="py-1 text-start font-medium">{t('masterData.weights.test')}</th>
              <th className="py-1 text-start font-medium">{t('masterData.weights.weight')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="py-1 pe-2">
                  <Input
                    aria-label={`${t('masterData.weights.test')} ${i + 1}`}
                    value={r.testCode}
                    onChange={(e) => setRow(i, { testCode: e.target.value })}
                  />
                </td>
                <td className="py-1 pe-2">
                  <Input
                    aria-label={`${t('masterData.weights.weight')} ${r.testCode || i + 1}`}
                    inputMode="decimal"
                    value={r.weight}
                    onChange={(e) => setRow(i, { weight: e.target.value })}
                  />
                </td>
                <td className="py-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setRows((rs) => rs.filter((_x, j) => j !== i))}
                  >
                    {t('masterData.weights.remove')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setRows((rs) => [...rs, { testCode: '', weight: '0' }])}
          >
            {t('masterData.weights.addTest')}
          </Button>
          <p
            className={
              check.ok ? 'text-sm tabular text-ink-muted' : 'text-sm font-medium tabular text-danger'
            }
          >
            {t('masterData.weights.sum', { sum: numeric ? check.sum : '—' })}
          </p>
        </div>
        {numeric && !check.ok && rows.length > 0 && (
          <p role="alert" className="text-sm text-danger">
            {t('masterData.weights.mustSum', { sum: check.sum })}
          </p>
        )}
        <Field label={t('masterData.reason')} hint={t('masterData.reasonHint')} error={error} required>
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
        <Button
          className="self-start"
          loading={save.isPending}
          disabled={!group || !valid || reason.trim().length < 5}
          onClick={() => {
            setError(undefined);
            save.mutate();
          }}
        >
          {t('masterData.weights.save')}
        </Button>
      </CardBody>
    </Card>
  );
}
