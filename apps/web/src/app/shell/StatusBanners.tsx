import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { useOfflineQueue } from '../../lib/online';
import { useSession } from '../../lib/session';
import { queueOwner } from '../../lib/offline-queue';
import { SyncDetails } from '../../features/sync/SyncDetails';
import { Button } from '../../components/ui/Button';

/** Offline and sync banner (PRD §13.5): says what is happening to the user's work, not just "offline". */
export function OfflineBanner() {
  const { t } = useTranslation();
  const { client, me, expired } = useSession();
  const owner = me ? queueOwner(me) : '';
  const q = useOfflineQueue(client, owner, !!me && !expired);
  const [details, setDetails] = useState(false);
  if (q.online && q.pending === 0 && q.failed === 0 && !details && !q.storageError) return null;
  const offline = !q.online;
  return (
    <>
      <div
        role="status"
        className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm sm:px-5 ${offline ? 'bg-ink text-page' : 'bg-insight-soft text-ink'}`}
      >
        {offline ? (
          <CloudOff aria-hidden className="size-4 shrink-0" />
        ) : q.failed > 0 ? (
          <TriangleAlert aria-hidden className="size-4 shrink-0 text-insight" />
        ) : (
          <RefreshCw aria-hidden className={`size-4 shrink-0 ${q.syncing ? 'animate-spin' : ''}`} />
        )}
        <span className="flex-1">
          {offline
            ? q.pending > 0
              ? t('offline.banner', { count: q.pending })
              : t('offline.bannerNone')
            : q.syncing
              ? t('offline.syncing')
              : q.pending > 0
                ? t('shell.pendingChanges', { count: q.pending })
                : null}
          {q.failed > 0 && (
            <span className="ms-2 font-medium">{t('shell.failedChanges', { count: q.failed })}</span>
          )}
        </span>
        {q.storageError && <span role="alert">{t('webRecovery.storageError')}</span>}
        {q.paused && <span>{t('webRecovery.authPaused')}</span>}
        {(q.pending > 0 || q.failed > 0 || q.storageError) && (
          <Button size="sm" variant="secondary" onClick={() => setDetails(true)}>
            {t('webRecovery.reviewChanges')}
          </Button>
        )}
        {!offline && (q.pending > 0 || q.storageError) && !q.syncing && (
          <Button size="sm" variant="secondary" onClick={() => void q.flush()}>
            {t('shell.syncNow')}
          </Button>
        )}
      </div>
      <SyncDetails
        open={details}
        onOpenChange={setDetails}
        owner={owner}
        onFlush={q.flush}
        syncing={q.syncing}
        paused={q.paused}
        online={q.online}
      />
    </>
  );
}

/** Diagonal "DEMO" watermark plus a ribbon, shown whenever the server runs on synthetic demo data. */
export function DemoWatermark() {
  const { t } = useTranslation();
  return (
    <>
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[5] overflow-hidden select-none">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[24deg] text-[18vw] leading-none font-black tracking-tight text-ink opacity-[0.035]">
          {t('app.demo')}
        </div>
      </div>
      <p className="flex items-center justify-center gap-2 border-b border-line bg-surface px-4 py-1 text-center text-xs font-medium text-ink-muted">
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-insight" />
        {t('shell.demoRibbon')}
      </p>
    </>
  );
}

/** Shown when the service worker has a new app version waiting (registered in main.tsx). */
export function UpdatePrompt() {
  const { t } = useTranslation();
  const [update, setUpdate] = useState<(() => void) | null>(null);
  useEffect(() => {
    const on = (e: Event) => setUpdate(() => (e as CustomEvent<() => void>).detail);
    window.addEventListener('kp:update-ready', on);
    return () => window.removeEventListener('kp:update-ready', on);
  }, []);
  if (!update) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-3 bg-action-soft px-4 py-2 text-sm text-ink"
    >
      {t('shell.updateReady')}
      <Button size="sm" onClick={update}>
        {t('shell.reload')}
      </Button>
    </div>
  );
}
