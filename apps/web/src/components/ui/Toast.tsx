import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { cn } from '../../lib/cn';

export interface ToastInput {
  message: string;
  tone?: 'info' | 'success' | 'error';
  /** Shows an Undo button; called if the user presses it before the toast closes. */
  onUndo?: () => void;
  durationMs?: number;
}
interface ToastItem extends ToastInput {
  id: number;
}

const ToastContext = createContext<((t: ToastInput) => void) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (t: ToastInput) => setItems((xs) => [...xs.slice(-3), { ...t, id: next.current++ }]),
    [],
  );
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        role="region"
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:start-auto md:end-6 md:bottom-6 md:items-end"
      >
        {items.map((it) => (
          <ToastView key={it.id} item={it} onClose={() => dismiss(it.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastView({ item, onClose }: { item: ToastItem; onClose: () => void }) {
  const { t } = useTranslation();
  const duration = item.durationMs ?? (item.onUndo ? 8000 : 5000);
  useEffect(() => {
    const h = setTimeout(onClose, duration);
    return () => clearTimeout(h);
  }, [duration, onClose]);
  const Icon = item.tone === 'error' ? CircleAlert : item.tone === 'success' ? CircleCheck : Info;
  return (
    <div
      role="status"
      className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-[var(--radius-card)] bg-ink px-4 py-3 text-sm text-page shadow-[var(--shadow-overlay)]"
    >
      <Icon aria-hidden className={cn('size-5 shrink-0', item.tone === 'error' && 'text-[#fca5a5]')} />
      <p className="flex-1">{item.message}</p>
      {item.onUndo && (
        <button
          type="button"
          className="rounded px-2 py-1 font-semibold text-[#bfd0ff] hover:bg-white/10"
          onClick={() => {
            item.onUndo?.();
            onClose();
          }}
        >
          {t('common.undo')}
        </button>
      )}
      <button
        type="button"
        aria-label={t('toast.dismiss')}
        className="rounded p-1 opacity-70 hover:opacity-100"
        onClick={onClose}
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}

export function useToast(): (t: ToastInput) => void {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
