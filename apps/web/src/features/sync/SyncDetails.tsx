import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { offlineQueue, type FailedWrite, type QueuedWrite } from '../../lib/offline-queue';
import { fmtDateTime } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { Dialog, Drawer } from '../../components/ui/overlays';
import { EmptyState } from '../../components/ui/states';

function sourceUrl(item: QueuedWrite): string | null {
  if (!/^\/training\/sessions\/[\w-]+$/.test(item.path)) return null;
  const body = item.body as { version?: number; squadId?: string; sessionDate?: string } | undefined;
  if (body?.version !== undefined) return item.path;
  if (!body?.squadId) return '/today';
  return `/training/sessions/new?${new URLSearchParams({ squad: body.squadId, date: body.sessionDate ?? '' })}`;
}
export function SyncDetails({
  open,
  onOpenChange,
  owner,
  onFlush,
  syncing,
  paused,
  online,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  owner: string;
  onFlush: () => Promise<unknown>;
  syncing: boolean;
  paused: boolean;
  online: boolean;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState<QueuedWrite[]>([]);
  const [failed, setFailed] = useState<FailedWrite[]>([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [discarding, setDiscarding] = useState<{ item: QueuedWrite; failed: boolean } | null>(null);
  useEffect(() => {
    if (!open || !owner) return;
    let alive = true;
    setLoading(true);
    const refresh = () =>
      void Promise.all([offlineQueue.pending(owner), offlineQueue.failed(owner)])
        .then(([p, f]) => {
          if (alive) {
            setPending(p);
            setFailed(f);
            setError(false);
          }
        })
        .catch(() => {
          if (alive) setError(true);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    refresh();
    const off = offlineQueue.subscribe(refresh);
    return () => {
      alive = false;
      off();
    };
  }, [open, owner]);
  const action = async (run: () => Promise<unknown>) => {
    try {
      setError(false);
      await run();
    } catch {
      setError(true);
    }
  };
  return (
    <>
      <Drawer open={open} onOpenChange={onOpenChange} title={t('webRecovery.syncTitle')}>
        <div className="flex flex-col gap-5 p-4">
          <p className="text-sm text-ink-muted">{t('webRecovery.scopeNote')}</p>
          {paused && (
            <p role="status" className="rounded bg-insight-soft p-3 text-sm">
              {t('webRecovery.authPaused')}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {t('webRecovery.storageError')}
            </p>
          )}
          {pending.length > 0 && (
            <Button
              variant="secondary"
              loading={syncing}
              disabled={!online}
              onClick={() => void action(onFlush)}
            >
              {t('shell.syncNow')}
            </Button>
          )}
          {loading && <p role="status">{t('common.loading')}</p>}
          {!loading && !error && pending.length === 0 && failed.length === 0 && (
            <EmptyState>{t('webRecovery.allSent')}</EmptyState>
          )}
          {(
            [
              ['pending', pending],
              ['failed', failed],
            ] as const
          ).map(
            ([kind, rows]) =>
              rows.length > 0 && (
                <section key={kind} aria-label={t(`webRecovery.${kind}`)}>
                  <h2 className="mb-2 text-sm font-semibold">
                    {t(`webRecovery.${kind}`)} · {rows.length}
                  </h2>
                  <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-line">
                    {rows.map((item) => {
                      const rejected = kind === 'failed' ? (item as FailedWrite) : null;
                      const transient = !!rejected && (rejected.status >= 500 || rejected.status === 429);
                      const source = sourceUrl(item);
                      const reason = rejected
                        ? rejected.status === 403
                          ? 'permission'
                          : rejected.status === 409 || rejected.status === 412
                            ? 'conflict'
                            : transient
                              ? 'temporary'
                              : 'invalid'
                        : null;
                      return (
                        <li key={item.id} className="flex flex-col gap-2 p-3">
                          <p className="break-words font-medium">{item.label}</p>
                          <p className="text-xs text-ink-muted">{fmtDateTime(item.createdAt)}</p>
                          {reason && <p className="text-sm text-ink-muted">{t(`webRecovery.${reason}`)}</p>}
                          <div className="flex flex-wrap items-center gap-2">
                            {transient && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={syncing}
                                onClick={() => void action(() => offlineQueue.retry(item.id!, owner))}
                              >
                                {t('common.retry')}
                              </Button>
                            )}
                            {rejected && !transient && source && (
                              <Link
                                to={source}
                                onClick={() => onOpenChange(false)}
                                className="inline-flex min-h-12 items-center px-2 text-sm font-medium text-action underline"
                              >
                                {t('webRecovery.openSource')}
                              </Link>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={syncing}
                              onClick={() => setDiscarding({ item, failed: kind === 'failed' })}
                            >
                              {t('webRecovery.discard')}
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ),
          )}
        </div>
      </Drawer>
      <Dialog
        open={!!discarding}
        onOpenChange={(next) => {
          if (!next) setDiscarding(null);
        }}
        title={t('webRecovery.discardTitle')}
        description={t('webRecovery.discardBody')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDiscarding(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() =>
                void action(async () => {
                  if (discarding) await offlineQueue.discard(discarding.item.id!, owner, discarding.failed);
                  setDiscarding(null);
                })
              }
            >
              {t('webRecovery.discard')}
            </Button>
          </>
        }
      />
    </>
  );
}
