import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { WatchlistQuery } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select } from '../../components/ui/fields';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { PageHeader, pick, useLang, useLookups } from '../registry/shared';
import { ComponentList, ContextLine, FlagBadges, MakeupCard, SignalRange } from './shared';

const FLAGS = ['high_signal', 'fast_learner', 'late_developer'] as const;

/** The talent watchlist (PRD §10.6 step 2, FR-TAL-01): flagged, nominated and monitored athletes in scope. */
export function WatchlistPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const lookups = useLookups();
  const toast = useToast();
  const qc = useQueryClient();
  const [f, setF] = useState<Record<keyof WatchlistQuery, string>>({
    sportId: '',
    sex: '',
    ageMin: '',
    ageMax: '',
    districtId: '',
    institutionId: '',
    minSignal: '',
    flag: '',
  });
  const query: WatchlistQuery = {
    sportId: f.sportId || undefined,
    sex: (f.sex || undefined) as WatchlistQuery['sex'],
    ageMin: f.ageMin ? Number(f.ageMin) : undefined,
    ageMax: f.ageMax ? Number(f.ageMax) : undefined,
    districtId: f.districtId || undefined,
    minSignal: f.minSignal ? Number(f.minSignal) : undefined,
    flag: f.flag || undefined,
  };
  const q = useQuery({
    queryKey: ['talent', 'watchlist', query],
    queryFn: () => client.talent.watchlist(query),
  });
  const mk = useQuery({
    queryKey: ['talent', 'makeup', query],
    queryFn: () => client.talent.watchlistMakeup(query),
  });
  const run = useMutation({
    mutationFn: () => client.talent.run(),
    onSuccess: async (r) => {
      toast({ tone: 'success', message: t('talent.ran', { count: r.signals, watchlist: r.watchlist }) });
      await qc.invalidateQueries({ queryKey: ['talent'] });
    },
    onError: (e) => toast({ tone: 'error', message: e.message }),
  });
  const set = (k: keyof WatchlistQuery) => (e: { target: { value: string } }) =>
    setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('talent.title')}
        intro={t('talent.subtitle')}
        actions={
          can('analytics.run') !== undefined && (
            <Button variant="secondary" loading={run.isPending} onClick={() => run.mutate()}>
              {t('talent.run')}
            </Button>
          )
        }
      />
      <ResultBreakdown title={t('pageHighlights.bySport')} labels={q.data?.map((r) => pick(lang, r.sportName, r.sportNameHi) || t('pageHighlights.unknown'))} />
      <p
        className="rounded-[var(--radius-input)] border border-line bg-sunken px-3 py-2 text-sm text-ink"
        role="note"
      >
        {t('talent.screeningAid')}
      </p>
      <div className="flex flex-wrap items-end gap-3" role="group" aria-label={t('common.filters')}>
        <Field label={t('talent.filters.sport')}>
          {({ id }) => (
            <Select id={id} value={f.sportId} onChange={set('sportId')}>
              <option value="">{t('talent.filters.any')}</option>
              {(lookups.data?.sports ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {pick(lang, s.name, s.nameHi)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('talent.filters.sex')}>
          {({ id }) => (
            <Select id={id} value={f.sex} onChange={set('sex')}>
              <option value="">{t('talent.filters.any')}</option>
              {(['F', 'M', 'X'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`sex.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('talent.filters.ageMin')} className="w-24">
          {({ id }) => <Input id={id} inputMode="numeric" value={f.ageMin} onChange={set('ageMin')} />}
        </Field>
        <Field label={t('talent.filters.ageMax')} className="w-24">
          {({ id }) => <Input id={id} inputMode="numeric" value={f.ageMax} onChange={set('ageMax')} />}
        </Field>
        {(lookups.data?.districts.length ?? 0) > 1 && (
          <Field label={t('talent.filters.district')}>
            {({ id }) => (
              <Select id={id} value={f.districtId} onChange={set('districtId')}>
                <option value="">{t('talent.filters.any')}</option>
                {(lookups.data?.districts ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {pick(lang, d.name, d.nameHi)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label={t('talent.filters.minSignal')} className="w-32">
          {({ id }) => <Input id={id} inputMode="numeric" value={f.minSignal} onChange={set('minSignal')} />}
        </Field>
        <Field label={t('talent.filters.flag')}>
          {({ id }) => (
            <Select id={id} value={f.flag} onChange={set('flag')}>
              <option value="">{t('talent.filters.any')}</option>
              {FLAGS.map((x) => (
                <option key={x} value={x}>
                  {t(`talent.flag.${x}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {q.isPending ? (
        <Skeleton className="h-64" />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <EmptyState>{t('talent.empty')}</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line">
          <table className="w-full text-sm">
            <caption className="sr-only">{t('talent.title')}</caption>
            <thead className="bg-sunken text-xs text-ink-muted">
              <tr>
                {(
                  ['athlete', 'signal', 'components', 'flags', 'context', 'competitions', 'review'] as const
                ).map((k) => (
                  <th key={k} className="px-3 py-2 text-start font-medium">
                    {t(`talent.col.${k}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.map((r) => (
                <tr key={r.athleteId} data-athlete={r.athleteId}>
                  <td className="px-3 py-2">
                    <Link
                      to={`/talent/athletes/${r.athleteId}`}
                      className="font-medium text-action underline-offset-2 hover:underline"
                    >
                      {pick(lang, r.nameEn, r.nameHi)}
                    </Link>
                    <span className="block text-xs text-ink-muted">
                      {[
                        `${r.age} · ${t(`sex.${r.sex}`, { defaultValue: r.sex })}`,
                        r.sportName ? pick(lang, r.sportName, r.sportNameHi) : null,
                        r.institutionName ? pick(lang, r.institutionName, r.institutionNameHi) : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <SignalRange signal={r.signal} lower={r.lower} upper={r.upper} />
                  </td>
                  <td className="px-3 py-2">
                    <ComponentList components={r.components} />
                  </td>
                  <td className="px-3 py-2">
                    <FlagBadges flags={r.flags} />
                  </td>
                  <td className="px-3 py-2">
                    <ContextLine
                      quarter={r.relativeAgeQuarter}
                      maturity={r.maturityCategory}
                      trainingAge={r.trainingAgeYears}
                    />
                  </td>
                  <td className="px-3 py-2 text-xs text-ink-muted">
                    {t('talent.verifiedCount', { verified: r.verified, unverified: r.unverified })}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {r.nominations > 0 && (
                      <span className="block font-medium text-ink">
                        {t('talent.nominatedCount', { count: r.nominations })}
                      </span>
                    )}
                    {r.lastAction && (
                      <span className="block text-ink-muted">
                        {`${t(`talent.action.${r.lastAction}`)} · ${fmtDate(r.lastActionAt)}`}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {mk.data && <MakeupCard data={mk.data} />}
    </div>
  );
}
