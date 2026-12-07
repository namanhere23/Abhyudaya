import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Dialog as RDialog, Popover as RPopover, Tooltip as RTooltip } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import { CircleHelp, X } from 'lucide-react';
import { cn } from '../../lib/cn';

const overlay =
  'fixed inset-0 z-40 bg-[var(--overlay)] data-[state=open]:animate-[kp-fade_var(--motion-base)_var(--ease-out)]';
const raised = 'border border-line bg-raised text-ink shadow-[var(--shadow-overlay)]';

/**
 * Focus returns to whatever opened the overlay when it closes (WCAG 2.4.3). Radix does this only for its
 * own Trigger; our overlays are opened from ordinary buttons, so the opener is remembered here. It is read
 * in a layout effect, before Radix moves focus into the overlay.
 */
function useReturnFocus(open: boolean) {
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open && document.activeElement instanceof HTMLElement && document.activeElement !== document.body)
      opener.current = document.activeElement;
  }, [open]);
  return (e: Event) => {
    const el = opener.current;
    opener.current = null;
    if (el?.isConnected) {
      e.preventDefault();
      el.focus();
    }
  };
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const { t } = useTranslation();
  const width = size === 'sm' ? 'max-w-sm' : size === 'lg' ? 'max-w-2xl' : 'max-w-lg';
  const returnFocus = useReturnFocus(open);
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className={overlay} />
        <RDialog.Content
          onCloseAutoFocus={returnFocus}
          className={cn(
            'fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[var(--radius-card)]',
            raised,
            width,
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              <RDialog.Title className="text-lg font-semibold">{title}</RDialog.Title>
              {description ? (
                <RDialog.Description className="mt-1 text-sm text-ink-muted">
                  {description}
                </RDialog.Description>
              ) : (
                <RDialog.Description className="sr-only">{title}</RDialog.Description>
              )}
            </div>
            <RDialog.Close
              aria-label={t('common.close')}
              className="rounded-[var(--radius-input)] p-1.5 text-ink-muted hover:bg-sunken hover:text-ink"
            >
              <X aria-hidden className="size-5" />
            </RDialog.Close>
          </div>
          {children && <div className="px-5 py-4">{children}</div>}
          {footer && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>
          )}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/** Side panel (end edge on desktop, full width on phones). */
export function Drawer({
  open,
  onOpenChange,
  title,
  children,
  side = 'end',
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: ReactNode;
  children: ReactNode;
  side?: 'start' | 'end';
}) {
  const { t } = useTranslation();
  const returnFocus = useReturnFocus(open);
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className={overlay} />
        <RDialog.Content
          onCloseAutoFocus={returnFocus}
          className={cn(
            'fixed top-0 bottom-0 z-50 flex w-full max-w-md flex-col',
            raised,
            side === 'end' ? 'end-0 border-y-0 border-e-0' : 'start-0 border-y-0 border-s-0',
          )}
        >
          <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
            <RDialog.Title className="text-lg font-semibold">{title}</RDialog.Title>
            <RDialog.Description className="sr-only">{title}</RDialog.Description>
            <RDialog.Close
              aria-label={t('common.close')}
              className="rounded-[var(--radius-input)] p-1.5 text-ink-muted hover:bg-sunken hover:text-ink"
            >
              <X aria-hidden className="size-5" />
            </RDialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto">{children}</div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export function Popover({
  trigger,
  children,
  align = 'end',
  className,
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: 'start' | 'center' | 'end';
  className?: string;
}) {
  return (
    <RPopover.Root>
      <RPopover.Trigger asChild>{trigger}</RPopover.Trigger>
      <RPopover.Portal>
        <RPopover.Content
          align={align}
          sideOffset={6}
          className={cn('z-50 rounded-[var(--radius-card)] p-3', raised, className)}
        >
          {children}
        </RPopover.Content>
      </RPopover.Portal>
    </RPopover.Root>
  );
}

export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <RTooltip.Provider delayDuration={300}>
      <RTooltip.Root>
        <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
        <RTooltip.Portal>
          <RTooltip.Content
            sideOffset={6}
            className="z-50 max-w-xs rounded-[var(--radius-input)] bg-ink px-2.5 py-1.5 text-xs text-page"
          >
            {content}
          </RTooltip.Content>
        </RTooltip.Portal>
      </RTooltip.Root>
    </RTooltip.Provider>
  );
}

/**
 * "How was this calculated?" (PRD FR-ANL-07): every score shows its definition, inputs and freshness.
 * Uses a popover (click/tap), not a hover tooltip, so it works on touch screens.
 */
export function DefinitionTooltip({
  title,
  children,
  label,
}: {
  title: ReactNode;
  children: ReactNode;
  label?: string;
}) {
  const { t } = useTranslation();
  return (
    <Popover
      align="start"
      className="w-80 max-w-[calc(100vw-2rem)]"
      trigger={
        <button
          type="button"
          className="inline-flex items-center gap-1 text-xs font-medium text-action underline-offset-2 hover:underline"
        >
          <CircleHelp aria-hidden className="size-3.5" />
          {label ?? t('common.howCalculated')}
        </button>
      }
    >
      <p className="text-sm font-semibold">{title}</p>
      <div className="mt-1.5 text-sm leading-relaxed text-ink-muted">{children}</div>
    </Popover>
  );
}
