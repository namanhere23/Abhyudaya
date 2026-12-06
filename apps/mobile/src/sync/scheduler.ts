import { backoffDelay } from './backoff';
import type { SyncEngine } from './engine';

export interface SchedulerOptions {
  /** Regular sync interval while the app is open (`sync.interval_minutes`). */
  intervalMs: () => number;
  /** Longest wait after failures (`sync.retry_max_minutes`). */
  retryMaxMs: () => number;
  /** First retry delay; doubles per consecutive failure. */
  retryBaseMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  random?: () => number;
}

export type SyncTrigger = 'start' | 'reconnect' | 'foreground' | 'interval' | 'retry' | 'write' | 'manual';

/**
 * When to sync: on start, on reconnect, when the app comes to the foreground, after a local write, every
 * interval, and after a failure with exponential back-off and jitter. Timers are injectable for tests.
 */
export class SyncScheduler {
  private timer: unknown = null;
  private failures = 0;
  private stopped = false;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  /** When the next automatic attempt is due (ms since epoch), for the sync details screen. */
  nextAt: number | null = null;

  constructor(
    private readonly engine: Pick<SyncEngine, 'sync'>,
    private readonly opts: SchedulerOptions,
  ) {
    this.setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  }

  async trigger(_reason: SyncTrigger): Promise<boolean> {
    if (this.stopped) return false;
    this.cancel();
    try {
      await this.engine.sync();
      this.failures = 0;
      this.schedule(this.opts.intervalMs());
      return true;
    } catch {
      const delay = backoffDelay(this.failures, {
        baseMs: this.opts.retryBaseMs ?? 5_000,
        maxMs: this.opts.retryMaxMs(),
        random: this.opts.random,
      });
      this.failures++;
      this.schedule(delay);
      return false;
    }
  }

  get consecutiveFailures(): number {
    return this.failures;
  }

  stop() {
    this.stopped = true;
    this.cancel();
  }

  private schedule(ms: number) {
    this.nextAt = Date.now() + ms;
    this.timer = this.setTimer(() => {
      this.timer = null;
      void this.trigger(this.failures ? 'retry' : 'interval');
    }, ms);
  }

  private cancel() {
    if (this.timer !== null) this.clearTimer(this.timer);
    this.timer = null;
    this.nextAt = null;
  }
}
