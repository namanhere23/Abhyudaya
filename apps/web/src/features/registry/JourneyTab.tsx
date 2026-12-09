import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { AthleteDetail, CoachDetail } from '@khel/api-client';
import { istToday } from '@khel/core';
import { useSession } from '../../lib/session';
import { fmtDate, fmtNumber } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { pick, useLang } from './shared';
import { fmtPerformance } from '../competitions/shared';

type Subject = { athlete: AthleteDetail; coach?: never } | { coach: CoachDetail; athlete?: never };
type Group = 'registry' | 'assessments' | 'competition' | 'reviews' | 'achievements';
type Milestone = { group: Group; id: string; date: string | null; title: string; detail: string };
const pageSize = 20;
export default function JourneyTab({ athlete, coach }: Subject) {
  const { t } = useTranslation(),
    lang = useLang(),
    { client, can, me } = useSession();
  const kind = athlete ? 'athlete' : 'coach',
    id = (athlete ?? coach).id;
  const key = ['journey', me?.user.id, me?.position.id, kind, id];
  const competitions = useQuery({
    queryKey: [...key, 'competitions'],
    queryFn: () => client.competitions.record(id),
    enabled: !!athlete && !!can('competitions.view'),
    retry: false,
  });
  const awards = useQuery({
    queryKey: [...key, 'awards'],
    queryFn: () => client.gamification.profile(kind, id),
    enabled: !!can('gamification.view'),
    retry: false,
  });
  const assessments = useQuery({
    queryKey: [...key, 'assessments'],
    queryFn: () => client.insights.assessmentHistory(id, {}),
    enabled: !!athlete && !!can('results.view'),
    retry: false,
  });
  const reviews = useQuery({
    queryKey: [...key, 'reviews'],
    queryFn: () => client.coaching.history(id),
    enabled: !!coach && !!can('coach_dev.view'),
    retry: false,
  });
  const [group, setGroup] = useState('');
  const [year, setYear] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const events: Milestone[] = [];
  const push = (
    group: Group,
    id: string,
    date: string | null,
    title: string,
    ...fields: (string | null | undefined)[]
  ) => events.push({ group, id: group + id, date, title, detail: fields.filter(Boolean).join(' · ') });
  if (athlete) {
    for (const e of athlete.enrolments) {
      const centre = pick(lang, e.institutionName, e.institutionNameHi),
        sport = pick(lang, e.sportName, e.sportNameHi);
      push('registry', e.id + '-start', e.startOn, t('journey.enrolled'), sport, centre, e.squadName);
      if (e.endOn)
        push('registry', e.id + '-end', e.endOn, t('journey.enrolmentEnd'), sport, centre, e.squadName);
    }
  } else {
    if (coach.joinedOn) push('registry', 'joined', coach.joinedOn, t('journey.joined'));
    for (const [i, q] of coach.qualifications.entries()) {
      push(
        'registry',
        'qualification-' + i,
        q.year?.toString() ?? null,
        q.name,
        t('registry.fields.qualification'),
        q.issuer,
      );
    }
    for (const a of coach.assignments) {
      const role = t('journey.' + a.role);
      push(
        'registry',
        a.id + '-start',
        a.validFrom,
        t('journey.assignmentStart'),
        role,
        a.squadName,
        a.institutionName,
      );
      if (a.validTo)
        push(
          'registry',
          a.id + '-end',
          a.validTo,
          t('journey.assignmentEnd'),
          role,
          a.squadName,
          a.institutionName,
        );
    }
  }
  for (const s of assessments.data ?? [])
    for (const p of s.points)
      push(
        'assessments',
        p.resultId,
        p.measuredOn,
        pick(lang, s.nameEn, s.nameHi),
        p.value !== null ? fmtNumber(p.value, s.decimals) + ' ' + s.unit : null,
        p.eventName,
      );
  for (const r of reviews.data?.index ?? [])
    push(
      'reviews',
      'review-' + r.periodEnd + r.sportId,
      r.periodEnd,
      t('journey.review'),
      pick(lang, r.sportName ?? '', r.sportNameHi),
      r.estimate !== null
        ? t('journey.index', { value: fmtNumber(r.estimate, 1) })
        : t('journey.insufficient'),
    );
  for (const r of competitions.data?.results ?? []) {
    push(
      'competition',
      r.id,
      r.startOn,
      pick(lang, r.competitionName, r.competitionNameHi),
      pick(lang, r.eventName, r.eventNameHi),
      r.performance !== null ? fmtPerformance(r.performance, r.unit) : null,
      r.rank !== null ? t('journey.place', { rank: r.rank }) : null,
      r.medal ? t('competition.medal.' + r.medal) : null,
      t('competition.verificationState.' + r.verification),
    );
  }
  for (const b of competitions.data?.bouts ?? [])
    push(
      'competition',
      b.id,
      b.boutDate,
      b.competitionName ?? t('journey.bout'),
      t('journey.' + b.outcome),
      b.score,
      t('competition.verificationState.' + b.verification),
    );
  for (const r of competitions.data?.ratings ?? [])
    push('competition', r.sportId + r.periodEnd, r.periodEnd, t('journey.rating'), fmtNumber(r.rating, 1));
  for (const b of awards.data?.badges ?? [])
    if (b.earned && b.lastAwardedAt)
      push(
        'achievements',
        b.code,
        istToday(new Date(b.lastAwardedAt)),
        pick(lang, b.nameEn, b.nameHi),
        t('journey.badge'),
      );
  for (const r of awards.data?.personalRecords ?? [])
    push(
      'achievements',
      r.testCode + r.setOn + r.value,
      r.setOn,
      t('journey.record'),
      pick(lang, r.nameEn, r.nameHi),
      fmtNumber(r.value, r.decimals) + ' ' + r.unit,
    );
  events.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id));
  const queries = [competitions, awards, assessments, reviews];
  const loading = queries.some((q) => q.isLoading);
  const years = [...new Set(events.flatMap((e) => (e.date ? [e.date.slice(0, 4)] : [])))];
  const groups = [...new Set(events.map((e) => e.group))];
  const visible = events.filter((e) => (!group || group === e.group) && (!year || e.date?.startsWith(year)));
  return (
    <Card>
      <CardHeader title={t('journey.title')} description={t('journey.description')} />
      <CardBody>
        <div className="mb-4 flex flex-wrap gap-4 text-sm font-medium underline">
          {athlete && (!!can('training.view') || !!can('results.view')) && (
            <Link to={'/athletes/' + id + '?tab=history'}>{t('journey.training')}</Link>
          )}
          {athlete && !!can('portal.view') && <Link to="/portal">{t('nav.portal')}</Link>}
          {athlete && !!can('goals.view') && (
            <Link to={'/athletes/' + id + '?tab=goals'}>{t('profile.tabs.goals')}</Link>
          )}
          {coach && !!can('coach_dev.view') && (
            <Link to={'/coaches/' + id + '/development'}>{t('registry.coaches.development')}</Link>
          )}
          {!!can('gamification.view') && (
            <Link to={'/' + (athlete ? 'athletes' : 'coaches') + '/' + id + '/achievements'}>
              {t('gamification.open')}
            </Link>
          )}
        </div>
        {loading && <Skeleton className="h-12" />}
        {groups.length > 0 && (
          <label className="mb-3 flex items-center gap-2 text-sm">
            {t('journey.group')}{' '}
            <select
              value={group}
              onChange={(e) => {
                setGroup(e.target.value);
                setLimit(pageSize);
              }}
            >
              <option value="">{t('journey.allTypes')}</option>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {t('journey.groups.' + g)}
                </option>
              ))}
            </select>
          </label>
        )}
        {years.length > 1 && (
          <label className="mb-3 flex items-center gap-2 text-sm">
            {t('journey.year')}{' '}
            <select
              value={year}
              onChange={(e) => {
                setYear(e.target.value);
                setLimit(pageSize);
              }}
            >
              <option value="">{t('journey.allYears')}</option>
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </label>
        )}
        {queries.map(
          (q, i) => q.isError && <ErrorState key={i} error={q.error} onRetry={() => void q.refetch()} />,
        )}
        {!visible.length && !loading && !queries.some((q) => q.isError) && <p>{t('journey.empty')}</p>}
        <ol className="divide-y divide-line">
          {visible.slice(0, limit).map((e) => (
            <li key={e.id} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr]">
              <span className="text-sm tabular text-ink-muted">
                {!e.date ? t('journey.undated') : e.date.length === 4 ? e.date : fmtDate(e.date)}
              </span>
              <div>
                <strong>{e.title}</strong>
                {e.detail && <p className="text-sm">{e.detail}</p>}
              </div>
            </li>
          ))}
        </ol>
        {limit < visible.length && (
          <Button variant="secondary" onClick={() => setLimit((n) => n + pageSize)}>
            {t('journey.more')}
          </Button>
        )}
      </CardBody>
    </Card>
  );
}
