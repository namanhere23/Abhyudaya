import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ArrowUpRight, CalendarDays, ChevronRight, Users } from 'lucide-react';
import type { TodayView } from '@khel/api-client';
import { fmtDate, fmtNumber } from '../../lib/format';
import { ApprovalBadge } from './shared';
import './today-schedule.css';

type Squad = TodayView['squads'][number];
type Session = Squad['sessions'][number];
type ScheduleRow = { squad: Squad; start: string | null; minutes: number; session?: Session };

/** A recorded session replaces its own squad's timetable slot. Sessions without a time appear last. */
function scheduleFor(squads: Squad[]): ScheduleRow[] {
  const entries: ScheduleRow[] = [];
  for (const squad of squads) {
    const loggedStarts = new Set(squad.sessions.map((s) => s.startTime));
    for (const session of squad.sessions) {
      entries.push({ squad, start: session.startTime, minutes: session.actualMinutes, session });
    }
    for (const slot of squad.scheduled) {
      if (!loggedStarts.has(slot.start)) entries.push({ squad, start: slot.start, minutes: slot.minutes });
    }
  }
  return entries.sort((a, b) => (a.start ?? '99:99').localeCompare(b.start ?? '99:99'));
}

export function TodaySchedule({ today, record }: { today: TodayView; record: boolean }) {
  const { t } = useTranslation();
  const schedule = scheduleFor(today.squads);
  const totals = schedule.reduce(
    (sum, row) => ({
      minutes: sum.minutes + (row.session?.actualMinutes ?? 0),
      present: sum.present + (row.session?.present ?? 0),
      marked: sum.marked + (row.session?.marked ?? 0),
    }),
    { minutes: 0, present: 0, marked: 0 },
  );
  const metrics = [
    { label: t('training.today.sessionTotal'), value: schedule.length },
    {
      label: t('training.today.rosterEntries'),
      value: today.squads.reduce((sum, s) => sum + s.athleteCount, 0),
    },
    { label: t('training.today.loggedMinutes'), value: totals.minutes },
  ];
  return (
    <>
      <dl className="today-metrics">
        {metrics.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="scoreboard">{fmtNumber(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="today-columns">
        <section aria-labelledby="today-schedule-title" className="min-w-0">
          <header className="today-section-head">
            <h2 id="today-schedule-title">{t('training.today.schedule')}</h2>
            <time dateTime={today.date} className="flex items-center gap-1.5 text-xs text-ink-muted tabular">
              <CalendarDays aria-hidden className="size-4" /> {fmtDate(today.date)}
            </time>
          </header>
          {schedule.length ? (
            <ol className="divide-y divide-line">
              {schedule.map((row) => (
                <ScheduleItem
                  key={row.session?.id ?? `${row.squad.id}-${row.start}`}
                  row={row}
                  date={today.date}
                  record={record}
                />
              ))}
            </ol>
          ) : (
            <p className="today-empty">{t('training.today.notScheduled')}</p>
          )}
        </section>
        <div className="min-w-0 space-y-7">
          <section aria-labelledby="today-squads-title">
            <header className="today-section-head">
              <h2 id="today-squads-title">{t('nav.squads')}</h2>
            </header>
            <ul className="divide-y divide-line">
              {today.squads.map((squad) => (
                <li key={squad.id} className="py-2">
                  <Link
                    className="group flex min-h-11 items-center gap-3 py-1 text-ink"
                    to={`/training/squads/${squad.id}`}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-input)] bg-sunken text-ink-muted">
                      <Users aria-hidden className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold [overflow-wrap:anywhere] group-hover:underline">
                        {squad.name}
                      </span>
                      <span className="block text-xs leading-relaxed text-ink-muted">
                        {squad.institutionName} ·{' '}
                        {t('training.today.athletes', { count: squad.athleteCount })}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-muted" />
                  </Link>
                  {record && !squad.scheduled.length && !squad.sessions.length && (
                    <Link
                      className="today-action"
                      to={`/training/sessions/new?squad=${squad.id}&date=${today.date}`}
                    >
                      {t('training.today.logSession')} <ArrowUpRight aria-hidden className="size-4" />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="today-attendance-title">
            <header className="today-section-head">
              <h2 id="today-attendance-title">{t('training.today.attendance')}</h2>
            </header>
            {totals.marked ? (
              <div className="py-4">
                <p id="today-attendance-marks" className="mb-3 text-sm font-semibold tabular">
                  {t('training.today.logged', {
                    present: fmtNumber(totals.present),
                    marked: fmtNumber(totals.marked),
                  })}
                </p>
                <meter
                  aria-labelledby="today-attendance-title today-attendance-marks"
                  min={0}
                  max={totals.marked}
                  value={totals.present}
                  className="today-attendance-meter"
                />
              </div>
            ) : (
              <p className="today-empty">{t('training.today.noMarks')}</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function ScheduleItem({ row, date, record }: { row: ScheduleRow; date: string; record: boolean }) {
  const { t } = useTranslation();
  const { session, squad, start, minutes } = row;
  return (
    <li className="today-session">
      <div className="today-session-time">
        <span className="scoreboard">{start ?? '—'}</span>
        <span className="text-xs text-ink-muted">
          {t('training.today.duration', { minutes: fmtNumber(minutes) })}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="font-semibold [overflow-wrap:anywhere]">{squad.name}</h3>
          {session && <ApprovalBadge status={session.approvalStatus} />}
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          {squad.institutionName}
          {session && (
            <>
              {' '}
              ·{' '}
              {session.marked
                ? t('training.today.logged', {
                    present: fmtNumber(session.present),
                    marked: fmtNumber(session.marked),
                  })
                : t('training.today.sessionUnmarked')}
            </>
          )}
        </p>
        {(session || record) && (
          <Link
            className="today-action"
            to={
              session
                ? `/training/sessions/${session.id}`
                : `/training/sessions/new?squad=${squad.id}&date=${date}&start=${start}&minutes=${minutes}`
            }
          >
            {t(session ? 'training.today.openSession' : 'training.today.logSession')}{' '}
            <ArrowUpRight aria-hidden className="size-4" />
          </Link>
        )}
      </div>
    </li>
  );
}
