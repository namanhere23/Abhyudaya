import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ColumnDef } from '@tanstack/react-table';
import { ApiError, type PositionRow } from '@khel/api-client';
import { DataTable } from '../../components/data/DataTable';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/fields';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang } from '../registry/shared';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Positions in the caller's area and who holds them; hand over a post or switch an account off (FR-ADM-01). */
export function UsersPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [handing, setHanding] = useState<PositionRow | null>(null);
  const list = useQuery({
    queryKey: ['admin', 'positions', q],
    queryFn: () => client.admin.users.positions({ q: q.trim() || undefined, limit: 200 }),
  });
  const active = useMutation({
    mutationFn: (p: { userId: string; active: boolean }) => client.admin.users.setActive(p.userId, p.active),
    onSuccess: async (_r, p) => {
      toast({ message: t(p.active ? 'usersAdmin.activated' : 'usersAdmin.deactivated'), tone: 'success' });
      await qc.invalidateQueries({ queryKey: ['admin', 'positions'] });
    },
  });

  const columns = useMemo<ColumnDef<PositionRow, unknown>[]>(
    () => [
      {
        id: 'title',
        accessorFn: (p) => pick(lang, p.title, p.titleHi),
        header: t('usersAdmin.position'),
        cell: (c) => (
          <div className="py-1.5">
            <p className="font-medium">{String(c.getValue())}</p>
            <p className="text-xs text-ink-muted">{t(`roles.${c.row.original.role}`)}</p>
          </div>
        ),
      },
      {
        id: 'holder',
        accessorFn: (p) => p.holderName ?? '',
        header: t('usersAdmin.holder'),
        cell: (c) =>
          c.row.original.holderName ? (
            <span>
              {c.row.original.holderName}
              {c.row.original.holderPhone && (
                <span className="ms-2 text-xs text-ink-muted tabular">{c.row.original.holderPhone}</span>
              )}
            </span>
          ) : (
            <Badge>{t('usersAdmin.vacant')}</Badge>
          ),
      },
      {
        id: 'active',
        accessorFn: (p) => p.isActive,
        header: t('usersAdmin.active'),
        cell: (c) => (
          <Badge tone={c.row.original.isActive ? 'action' : 'neutral'}>
            {t(c.row.original.isActive ? 'usersAdmin.active' : 'usersAdmin.inactive')}
          </Badge>
        ),
      },
      {
        id: 'actions',
        header: '',
        enableSorting: false,
        cell: (c) => {
          const p = c.row.original;
          return (
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setHanding(p)}>
                {t('usersAdmin.transfer')}
              </Button>
              {p.holderUserId && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => active.mutate({ userId: p.holderUserId!, active: !p.isActive })}
                >
                  {t(p.isActive ? 'usersAdmin.deactivate' : 'usersAdmin.activate')}
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [t, lang, active],
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('usersAdmin.title')} intro={t('usersAdmin.intro')} />
      <ResultBreakdown title={t('pageHighlights.byRole')} labels={list.data?.map((p) => t(`roles.${p.role}`))} />
      <Field label={t('usersAdmin.search')} className="max-w-sm">
        {({ id }) => <Input id={id} type="search" value={q} onChange={(e) => setQ(e.target.value)} />}
      </Field>
      {list.isPending ? (
        <Skeleton className="h-80" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <DataTable
          data={list.data}
          columns={columns}
          caption={t('usersAdmin.title')}
          getRowId={(p) => p.id}
        />
      )}
      {handing && <TransferDialog position={handing} onClose={() => setHanding(null)} />}
    </div>
  );
}

function TransferDialog({ position, onClose }: { position: PositionRow; onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [userId, setUserId] = useState('');
  const [error, setError] = useState<string>();
  const transfer = useMutation({
    mutationFn: () => client.admin.users.transfer(position.id, userId.trim()),
    onSuccess: async () => {
      toast({ message: t('usersAdmin.transferred'), tone: 'success' });
      await qc.invalidateQueries({ queryKey: ['admin', 'positions'] });
      onClose();
    },
    onError: (err) =>
      setError(err instanceof ApiError ? (err.problem?.detail ?? err.message) : t('errors.networkNotSaved')),
  });
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t('usersAdmin.transferTitle', { title: pick(lang, position.title, position.titleHi) })}
      description={t('usersAdmin.intro')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            loading={transfer.isPending}
            disabled={!UUID.test(userId.trim())}
            onClick={() => transfer.mutate()}
          >
            {t('usersAdmin.transfer')}
          </Button>
        </>
      }
    >
      <Field label={t('usersAdmin.newHolder')} error={error} required>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            className="font-mono"
          />
        )}
      </Field>
    </Dialog>
  );
}
