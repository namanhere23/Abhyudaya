import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAST_ACTIVITY_KEY, startIdleTimer } from './idle';

const MIN = 60_000;

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe('startIdleTimer (auth.web_idle_minutes)', () => {
  let target: EventTarget;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T04:30:00Z'));
    target = new EventTarget();
  });
  afterEach(() => vi.useRealTimers());

  it('signs out after the configured minutes without activity, once', () => {
    const onIdle = vi.fn();
    startIdleTimer(30, onIdle, { target, storage: memoryStorage() });
    vi.advanceTimersByTime(29 * MIN);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(MIN);
    expect(onIdle).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60 * MIN);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('starts the count again on activity', () => {
    const onIdle = vi.fn();
    startIdleTimer(30, onIdle, { target, storage: memoryStorage() });
    vi.advanceTimersByTime(25 * MIN);
    target.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(25 * MIN);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(6 * MIN);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('counts activity in another tab', () => {
    const storage = memoryStorage();
    const onIdle = vi.fn();
    startIdleTimer(30, onIdle, { target, storage });
    vi.advanceTimersByTime(25 * MIN);
    storage.setItem(LAST_ACTIVITY_KEY, String(Date.now())); // the user is working in the other tab
    vi.advanceTimersByTime(25 * MIN);
    expect(onIdle).not.toHaveBeenCalled();
  });

  it('signs out as soon as a tab that slept past the limit becomes visible', () => {
    const onIdle = vi.fn();
    startIdleTimer(30, onIdle, { target, storage: memoryStorage() });
    vi.setSystemTime(Date.now() + 90 * MIN); // the laptop was closed: no timers ran
    target.dispatchEvent(new Event('visibilitychange'));
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('stops listening when stopped', () => {
    const onIdle = vi.fn();
    const stop = startIdleTimer(30, onIdle, { target, storage: memoryStorage() });
    stop();
    vi.advanceTimersByTime(60 * MIN);
    expect(onIdle).not.toHaveBeenCalled();
  });
});
