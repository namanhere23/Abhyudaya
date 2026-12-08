import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { FileUp, UserPlus } from 'lucide-react';
import type { AthleteQuery, AthleteRow } from '@khel/api-client';
import { ageInYears } from '@khel/core';
import { DataTable } from '../../components/data/DataTable';
import { FilterBar, useFilters, type FilterSpec } from '../../components/data/FilterBar';
import { Button } from '../../components/ui/Button';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { ConsentBadge, PageHeader, pick, useLang, useLookups } from './shared';

const PAGE = 50;

/** Athlete search (PRD FR-REG-04): either script or ID, filters in the URL, scope applied by the server. */
export function AthletesPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const { client, can } = useSession();
  const lookups = useLookups();

  const specs: FilterSpec[] = useMemo(
    () => [
      {
        key: 'q',
        label: t('registry.athletes.search'),
        type: 'search',
        placeholder: t('registry.athletes.searchHint'),
      },
      {
        key: 'sportId',
        label: t('registry.fields.sport'),
        type: 'select',
        options: (lookups.data?.sports ?? []).map((s) => ({
          value: s.id,
          label: pick(lang, s.name, s.nameHi),
        })),
      },
      {
        key: 'districtId',
        label: t('registry.fields.district'),
        type: 'select',
        options: (lookups.data?.districts ?? []).map((d) => ({
          value: d.id,
          label: pick(lang, d.name, d.nameHi),
        })),
      },
      {
        key: 'sex',
        label: t('registry.fields.sex'),
        type: 'select',
        options: (['F', 'M', 'X'] as const).map((s) => ({ value: s, label: t(`sex.${s}`) })),
      },
      {
        key: 'consent',
        label: t('registry.consent.title'),
        type: 'select',
        options: (['full', 'core', 'none', 'withdrawn'] as const).map((c) => ({
          value: c,
          label: t(`registry.consent.status.${c}`),
        })),
      },
      {
        key: 'status',
        label: t('registry.fields.status'),
        type: 'select',
        options: (['active', 'exited', 'merged'] as const).map((s) => ({
          value: s,
          label: t(`registry.athleteStatus.${s}`),
        })),
      },
    ],
    [t, lang, lookups.data],
  );
  const f = useFilters(specs);
  const query: AthleteQuery = {
    q: f.q || undefined,
    sportId: f.sportId || undefined,
    districtId: f.districtId || undefined,
    sex: (f.sex || undefined) as AthleteQuery['sex'],
    consent: (f.consent || undefined) as AthleteQuery['consent'],
    status: (f.status || undefined) as AthleteQuery['status'],
    limit: PAGE,
  };

  const list = useInfiniteQuery({
    queryKey: ['registry', 'athletes', query],
    queryFn: ({ pageParam }) => client.registry.athletes.list({ ...query, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const total = list.data?.pages[0]?.total ?? 0;

  const columns = useMemo<ColumnDef<AthleteRow, unknown>[]>(
    () => [
      {
        id: 'name',
        accessorFn: (a) => pick(lang, a.nameEn, a.nameHi),
        header: t('registry.fields.name'),
        enableHiding: false,
        cell: (c) => (
          <div className="py-1.5">
            <p className="font-medium">{String(c.getValue())}</p>
            <p className="text-xs text-ink-muted tabular">{c.row.original.humanId}</p>
          </div>
        ),
      },
      {
        id: 'age',
        accessorFn: (a) => ageInYears(a.dateOfBirth, new Date()),
        header: t('registry.fields.age'),
        meta: { numeric: true },
      },
      { id: 'sex', accessorFn: (a) => t(`sex.${a.sex}`), header: t('registry.fields.sex') },
      {
        id: 'sport',
        accessorFn: (a) => pick(lang, a.sportName, a.sportNameHi),
        header: t('registry.fields.sport'),
      },
      {
        id: 'institution',
        accessorFn: (a) => a.institutionName ?? '—',
        header: t('registry.fields.institution'),
      },
      { id: 'squad', accessorFn: (a) => a.squadName ?? '—', header: t('registry.fields.squad') },
      {
        id: 'consent',
        accessorFn: (a) => a.consentStatus,
        header: t('registry.consent.title'),
        cell: (c) => <ConsentBadge status={c.row.original.consentStatus} />,
      },
    ],
    [t, lang],
  );

  const canManage = can('athletes.manage') !== undefined;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('nav.athletes')}
        intro={t('registry.athletes.intro')}
        actions={
          canManage && (
            <>
              <Button
                variant="secondary"
                icon={<FileUp aria-hidden className="size-4" />}
                onClick={() => navigate('/registry/import')}
              >
                {t('registry.import.title')}
              </Button>
              <Button
                icon={<UserPlus aria-hidden className="size-4" />}
                onClick={() => navigate('/athletes/new')}
              >
                {t('registry.athletes.register')}
              </Button>
            </>
          )
        }
      />
      <ResultBreakdown title={t('pageHighlights.bySport')} labels={rows.map((a) => pick(lang, a.sportName, a.sportNameHi) || t('pageHighlights.unknown'))} />
      <FilterBar specs={specs} />
      {list.isPending ? (
        <Skeleton className="h-80" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <DataTable
            data={rows}
            totalCount={total}
            columns={columns}
            caption={t('nav.athletes')}
            getRowId={(a) => a.id}
            onRowClick={(a) => navigate(`/athletes/${a.id}`)}
            initialHidden={['squad']}
            empty={t('common.noResults')}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-muted">
            <span className="tabular">{t('registry.showing', { shown: rows.length, total })}</span>
            {list.hasNextPage && (
              <Button
                variant="secondary"
                size="sm"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {t('registry.loadMore')}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
