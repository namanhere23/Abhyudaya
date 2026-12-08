/**
 * Web console idle sign-out (PRD §12, `auth.web_idle_minutes`). Activity in any tab of the console counts:
 * the last moment of activity is shared through localStorage, so a user working in one tab is not signed
 * out by another tab left open in the background.
 */
export const LAST_ACTIVITY_KEY = 'kp.lastActivity';
/** Set when the console signed the user out for inactivity, so the sign-in page can say why. */
export const IDLE_SIGNED_OUT_KEY = 'kp.idleSignedOut';

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'visibilitychange'] as const;
/** How often idleness is checked, and how often activity is written to storage. */
const TICK_MS = 15_000;
const WRITE_EVERY_MS = 5_000;

export interface IdleTimerOptions {
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  now?: () => number;
}

/**
 * Calls `onIdle` once after `minutes` without activity in any tab, then stops. Returns a function that stops
 * the timer. A tab that was asleep (a closed laptop) is checked again as soon as it becomes visible.
 */
export function startIdleTimer(minutes: number, onIdle: () => void, opts: IdleTimerOptions = {}): () => void {
  const target = opts.target ?? window;
  const storage = opts.storage ?? safeLocalStorage();
  const now = opts.now ?? Date.now;
  const limit = minutes * 60_000;
  let last = now();
  let written = 0;
  let stopped = false;

  const shared = () => {
    const v = Number(storage?.getItem(LAST_ACTIVITY_KEY));
    return Number.isFinite(v) ? v : 0;
  };
  const record = () => {
    last = now();
    if (last - written >= WRITE_EVERY_MS) {
      written = last;
      try {
        storage?.setItem(LAST_ACTIVITY_KEY, String(last));
      } catch {
        // Storage full or blocked: this tab still tracks its own activity.
      }
    }
  };
  const check = () => {
    if (stopped) return;
    if (now() - Math.max(last, shared()) >= limit) {
      stop();
      onIdle();
    }
  };
  const onActivity = (e: Event) => {
    // Coming back to a hidden tab is checked before it counts as activity, so a sleeping laptop signs out.
    if (e.type === 'visibilitychange') {
      check();
      if (stopped) return;
    }
    record();
  };

  record();
  for (const ev of ACTIVITY_EVENTS) target.addEventListener(ev, onActivity, { passive: true });
  const interval = setInterval(check, TICK_MS);
  function stop() {
    stopped = true;
    clearInterval(interval);
    for (const ev of ACTIVITY_EVENTS) target.removeEventListener(ev, onActivity);
  }
  return stop;
}

function safeLocalStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
