import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays } from 'lucide-react';
import { formatDateIST } from '@khel/core/time/index';

/** A date belongs to the Directorate's local day, even when the viewer is abroad. */
export function CalendarDate() {
  const { i18n } = useTranslation();
  const [date, setDate] = useState(() => formatDateIST(new Date()));
  useEffect(() => {
    const tick = () => setDate(formatDateIST(new Date()));
    const timer = window.setInterval(tick, 60_000);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, []);
  const iso = date.split('-').reverse().join('-');
  const weekday = new Intl.DateTimeFormat(i18n.language === 'hi' ? 'hi-IN' : 'en-IN', {
    weekday: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(iso + 'T00:00:00Z'));
  return (
    <time
      dateTime={iso}
      className="inline-flex shrink-0 items-center gap-2 text-xs font-semibold text-ink-muted"
    >
      <CalendarDays aria-hidden size={15} />
      <span>
        {weekday} <span aria-hidden>·</span> <span className="tabular">{date}</span>
      </span>
    </time>
  );
}
