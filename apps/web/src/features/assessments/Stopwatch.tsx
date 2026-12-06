import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';

const round2 = (ms: number) => Math.round(ms / 10) / 100;

/**
 * A stopwatch for hand-timed tests. Laps record split times (e.g. each 10 m of a shuttle); "Use" puts the
 * elapsed seconds into the attempt. Hand times are stored as measured and marked as stopwatch, and the
 * hand-timing adjustment is applied when comparing (FR-ASM-03). `now` is injectable for tests.
 */
export function Stopwatch({
  onUse,
  now = () => performance.now(),
}: {
  onUse: (seconds: number) => void;
  now?: () => number;
}) {
  const { t } = useTranslation();
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [stoppedMs, setStoppedMs] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const [, tick] = useState(0);

  const running = startedAt !== null;
  const elapsed = running ? stoppedMs + (now() - startedAt) : stoppedMs;

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => tick((n) => n + 1), 50);
    return () => clearInterval(id);
  }, [running]);

  const start = () => setStartedAt(now());
  const stop = () => {
    if (startedAt === null) return;
    setStoppedMs(stoppedMs + (now() - startedAt));
    setStartedAt(null);
  };
  const lap = () => {
    if (startedAt !== null) setLaps((l) => [...l, round2(stoppedMs + (now() - startedAt))]);
  };
  const reset = () => {
    setStartedAt(null);
    setStoppedMs(0);
    setLaps([]);
  };
  const seconds = round2(elapsed);

  return (
    <section aria-label={t('assessment.stopwatch.title')} className="flex flex-col gap-3">
      <output
        aria-live="off"
        className="block text-center text-4xl font-semibold tabular"
        data-testid="stopwatch-time"
      >
        {seconds.toFixed(2)}
      </output>
      <div className="grid grid-cols-3 gap-2">
        {running ? (
          <Button type="button" onClick={stop} size="lg">
            {t('assessment.stopwatch.stop')}
          </Button>
        ) : (
          <Button type="button" onClick={start} size="lg">
            {t('assessment.stopwatch.start')}
          </Button>
        )}
        <Button type="button" variant="secondary" size="lg" onClick={lap} disabled={!running}>
          {t('assessment.stopwatch.lap')}
        </Button>
        <Button type="button" variant="ghost" size="lg" onClick={reset} disabled={running}>
          {t('assessment.stopwatch.reset')}
        </Button>
      </div>
      {laps.length > 0 && (
        <ol aria-label={t('assessment.stopwatch.laps')} className="flex flex-wrap gap-2 text-sm tabular">
          {laps.map((l, i) => (
            <li key={i} className="rounded-full bg-sunken px-2 py-0.5">
              {i + 1}: {l.toFixed(2)}
            </li>
          ))}
        </ol>
      )}
      <Button
        type="button"
        variant="secondary"
        disabled={running || seconds === 0}
        onClick={() => onUse(seconds)}
      >
        {t('assessment.stopwatch.use', { value: seconds.toFixed(2) })}
      </Button>
    </section>
  );
}
