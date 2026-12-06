/**
 * Exponential back-off with "equal jitter": the delay doubles per failed attempt up to `maxMs`, and a
 * random half of it is added back, so many phones coming back online together do not retry in lock-step.
 */
export function backoffDelay(
  attempt: number,
  opts: { baseMs: number; maxMs: number; random?: () => number },
): number {
  const capped = Math.min(opts.maxMs, opts.baseMs * 2 ** Math.max(0, attempt));
  const r = (opts.random ?? Math.random)();
  return Math.round(capped / 2 + (capped / 2) * r);
}
