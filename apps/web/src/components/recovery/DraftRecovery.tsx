import { useContext, useEffect } from 'react';
import { UNSAFE_DataRouterContext, useBlocker } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/overlays';

export function DraftNotice({
  pending,
  saved,
  onRestore,
  onDiscard,
  kind,
}: {
  pending: boolean;
  saved: boolean;
  onRestore: () => void;
  onDiscard: () => void;
  kind: 'session' | 'registration';
}) {
  const { t } = useTranslation();
  if (!pending && !saved) return null;
  return (
    <section
      role="status"
      className="rounded-[var(--radius-card)] border border-line bg-action-soft px-4 py-3 text-sm"
    >
      <p className="font-medium">{t(pending ? 'webRecovery.restoreTitle' : 'webRecovery.saved')}</p>
      <p className="mt-1 text-ink-muted">{t(`webRecovery.${kind}Policy`)}</p>
      {pending && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={onRestore}>
            {t('webRecovery.restore')}
          </Button>
          <Button size="sm" variant="secondary" onClick={onDiscard}>
            {t('webRecovery.discardDraft')}
          </Button>
        </div>
      )}
    </section>
  );
}

/** Browser unload plus SPA route navigation; MemoryRouter component harnesses still get unload protection. */
export function UnsavedChangesGuard({ dirty, shouldBlock }: { dirty: boolean; shouldBlock?: () => boolean }) {
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  useEffect(() => {
    if (!dirty) return;
    const before = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', before);
    return () => window.removeEventListener('beforeunload', before);
  }, [dirty]);
  return dataRouter ? <RouteGuard dirty={dirty} shouldBlock={shouldBlock} /> : null;
}
function RouteGuard({ dirty, shouldBlock }: { dirty: boolean; shouldBlock?: () => boolean }) {
  const { t } = useTranslation();
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      (shouldBlock?.() ?? dirty) &&
      (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search),
  );
  return (
    <Dialog
      open={blocker.state === 'blocked'}
      title={t('webRecovery.leaveTitle')}
      description={t('webRecovery.leaveBody')}
      onOpenChange={(open) => {
        if (!open && blocker.state === 'blocked') blocker.reset();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={() => blocker.state === 'blocked' && blocker.reset()}>
            {t('webRecovery.stay')}
          </Button>
          <Button onClick={() => blocker.state === 'blocked' && blocker.proceed()}>
            {t('webRecovery.leave')}
          </Button>
        </>
      }
    />
  );
}
