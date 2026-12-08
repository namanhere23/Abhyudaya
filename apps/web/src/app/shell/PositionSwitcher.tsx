import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, LoaderCircle } from 'lucide-react';
import type { PositionSummary } from '@khel/core';
import { Popover } from '../../components/ui/overlays';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../lib/session';

export function positionTitle(p: PositionSummary, lang: string): string {
  return lang === 'hi' && p.titleHi ? p.titleHi : p.title;
}

/** Always visible: authority is meaningful on a phone as well as an official's desktop. */
export function PositionSwitcher() {
  const { t, i18n } = useTranslation();
  const { me, switchPosition, identityError } = useSession();
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);
  if (!me) return null;
  const switchTo = async (position: PositionSummary) => {
    if (pending || position.id === me.position.id) return;
    setPending(position.id);
    try {
      await switchPosition(position.id);
      toast({ message: `${t('shell.actingAs')} ${positionTitle(position, i18n.language)}`, tone: 'success' });
    } catch {
      // SessionProvider retains the failure across the safe workspace unmount/remount.
    } finally {
      setPending(null);
    }
  };

  return (
    <div>
      <Popover
        align="start"
        className="w-80 max-w-[calc(100vw-2rem)]"
        trigger={
          <button
            type="button"
            className="flex min-h-12 w-full items-center gap-2 rounded-[var(--radius-input)] px-2 text-start hover:bg-sunken lg:max-w-64"
          >
            <span className="sr-only">{t('shell.switchPosition')}:</span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-ink-muted">{t('shell.actingAs')}</span>
              <span className="block truncate text-sm font-medium text-ink">
                {positionTitle(me.position, i18n.language)}
              </span>
            </span>
            {pending ? (
              <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin" />
            ) : (
              <ChevronDown aria-hidden className="size-4 shrink-0 text-ink-muted" />
            )}
          </button>
        }
      >
        <p className="text-sm font-semibold text-ink">{t('shell.switchPosition')}</p>
        <p className="mt-1 text-xs text-ink-muted">{t('webUi.scope.explanation')}</p>
        <ul className="mt-3 flex max-h-80 flex-col overflow-y-auto">
          {me.positions.map((position) => (
            <li key={position.id}>
              <button
                type="button"
                disabled={pending !== null}
                aria-pressed={position.id === me.position.id}
                onClick={() => void switchTo(position)}
                className="flex min-h-12 w-full items-center justify-between gap-2 rounded-[var(--radius-input)] px-2 py-2 text-start text-sm hover:bg-sunken disabled:opacity-60"
              >
                <span className="min-w-0">
                  <span className="block break-words font-medium">
                    {positionTitle(position, i18n.language)}
                  </span>
                  <span className="block text-xs text-ink-muted">{t(`roles.${position.role}`)}</span>
                </span>
                {pending === position.id ? (
                  <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin" />
                ) : position.id === me.position.id ? (
                  <Check aria-hidden className="size-4 shrink-0 text-action" />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
        {pending && (
          <p role="status" className="mt-2 text-sm text-ink-muted">
            {t('webUi.scope.switching')}
          </p>
        )}
      </Popover>
      {identityError && (
        <p role="alert" className="px-2 pb-2 text-sm text-danger">
          {t('webUi.scope.failed')}
        </p>
      )}
    </div>
  );
}
