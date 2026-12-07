import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IconButton } from '../../components/ui/Button';

/**
 * Frame-accurate stepping for video review (FR-VID-05): ±1 frame buttons, a slider and arrow keys. Frames
 * are counted from 0; the label shows them from 1.
 */
export function FrameScrubber({
  frame,
  total,
  fps,
  onChange,
}: {
  frame: number;
  total: number;
  fps: number;
  onChange: (frame: number) => void;
}) {
  const { t } = useTranslation();
  const last = Math.max(0, total - 1);
  const go = (f: number) => onChange(Math.min(last, Math.max(0, Math.round(f))));
  const seconds = (frame / fps).toFixed(3);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <IconButton label={t('video.prevFrame')} onClick={() => go(frame - 1)} disabled={frame <= 0}>
          <ChevronLeft size={18} />
        </IconButton>
        <input
          type="range"
          className="min-w-0 flex-1 accent-[var(--color-action)]"
          aria-label={t('video.scrubber')}
          min={0}
          max={last}
          step={1}
          value={frame}
          onChange={(e) => go(Number(e.target.value))}
        />
        <IconButton label={t('video.nextFrame')} onClick={() => go(frame + 1)} disabled={frame >= last}>
          <ChevronRight size={18} />
        </IconButton>
      </div>
      <p className="text-xs tabular-nums text-ink-muted" aria-live="polite">
        {t('video.frame', { frame: frame + 1, total })} · {t('video.time', { seconds })}
      </p>
    </div>
  );
}
