import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { lazy, Suspense, useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { UserPlus } from 'lucide-react';
import type { CoachQuery, CoachRow } from '@khel/api-client';
import { journeyPath, type EmploymentType, type Sex } from '@khel/core';
import { DataTable } from '../../components/data/DataTable';
import { FilterBar, useFilters, type FilterSpec } from '../../components/data/FilterBar';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Checkbox } from '../../components/ui/fields';
import { Breadcrumbs } from '../../components/ui/misc';
import { Dialog } from '../../components/ui/overlays';
import { Badge } from '../../components/ui/StatusChip';
import { Tabs } from '../../components/ui/Tabs';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { IdCardSection } from './athlete-sections';
import { SelectField, TextField } from './form';
import { PageHeader, pick, problemFields, useLang, useLookups } from './shared';

/** Coach registry (FR-REG-06): search by sport, place, qualification and experience. */
export function CoachesPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const { client, can } = useSession();
  const lookups = useLookups();
  const [creating, setCreating] = useState(false);
  // Officials may filter by the latest shared development category; a coach sees only their own (P15).
  const devRule = can('coach_dev.view');
  const official = devRule !== undefined && devRule !== 'own_only';
  const specs: FilterSpec[] = useMemo(
    () => [
      { key: 'q', label: t('registry.coaches.search'), type: 'search' },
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
        key: 'employmentType',
        label: t('registry.fields.employment'),
        type: 'select',
        options: (lookups.data?.employmentTypes ?? []).map((e) => ({
          value: e,
          label: t(`registry.employment.${e}`),
        })),
      },
      {
        key: 'experienceMin',
        label: t('registry.coaches.experienceMin'),
        type: 'select',
        options: [2, 5, 10, 15].map((n) => ({
          value: String(n),
          label: t('registry.coaches.yearsPlus', { n }),
        })),
      },
      { key: 'qualification', label: t('registry.fields.qualification'), type: 'search' },
      ...(official
        ? [
            {
              key: 'category',
              label: t('coaching.search.category'),
              type: 'select' as const,
              options: (['above', 'as_expected', 'below', 'insufficient'] as const).map((c) => ({
                value: c,
                label: t(`coaching.category.${c}`),
              })),
            },
          ]
        : []),
    ],
    [t, lang, lookups.data, official],
  );
  const f = useFilters(specs);
  const query: CoachQuery = {
    q: f.q || undefined,
    sportId: f.sportId || undefined,
    districtId: f.districtId || undefined,
    employmentType: (f.employmentType || undefined) as EmploymentType | undefined,
    experienceMin: f.experienceMin ? Number(f.experienceMin) : undefined,
    qualification: f.qualification || undefined,
    category: (f.category || undefined) as CoachQuery['category'],
    limit: 50,
  };
  const list = useInfiniteQuery({
    queryKey: ['registry', 'coaches', query],
    queryFn: ({ pageParam }) => client.registry.coaches.list({ ...query, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const columns = useMemo<ColumnDef<CoachRow, unknown>[]>(
    () => [
      {
        id: 'name',
        accessorFn: (c) => pick(lang, c.nameEn, c.nameHi),
        header: t('registry.fields.name'),
        enableHiding: false,
        cell: (c) => (
          <div className="py-1.5">
            <p className="font-medium">{String(c.getValue())}</p>
            <p className="text-xs text-ink-muted tabular">{c.row.original.humanId}</p>
          </div>
        ),
      },
      { id: 'sports', accessorFn: (c) => c.sportNames.join(', '), header: t('registry.fields.sports') },
      { accessorKey: 'institutionName', header: t('registry.fields.institution') },
      {
        id: 'employment',
        accessorFn: (c) => t(`registry.employment.${c.employmentType}`),
        header: t('registry.fields.employment'),
      },
      { accessorKey: 'experienceYears', header: t('registry.fields.experience'), meta: { numeric: true } },
      { accessorKey: 'squadCount', header: t('nav.squads'), meta: { numeric: true } },
      {
        id: 'qualifications',
        accessorFn: (c) => c.qualifications.join(', ') || '—',
        header: t('registry.fields.qualification'),
      },
    ],
    [t, lang],
  );
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('nav.coaches')}
        intro={t('registry.coaches.intro')}
        actions={
          can('coaches.manage') !== undefined && (
            <Button icon={<UserPlus aria-hidden className="size-4" />} onClick={() => setCreating(true)}>
              {t('registry.coaches.register')}
            </Button>
          )
        }
      />
      <ResultBreakdown title={t('pageHighlights.byContract')} labels={rows.map((c) => t(`registry.employment.${c.employmentType}`))} />
      <FilterBar specs={specs} />
      {list.isPending ? (
        <Skeleton className="h-80" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <>
          <DataTable
            data={rows}
            totalCount={list.data?.pages[0]?.total}
            columns={columns}
            caption={t('nav.coaches')}
            getRowId={(c) => c.id}
            onRowClick={(c) => navigate(`/coaches/${c.id}`)}
            initialHidden={['qualifications']}
            empty={t('common.noResults')}
          />
          {list.hasNextPage && (
            <Button
              className="self-end"
              variant="secondary"
              size="sm"
              loading={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              {t('registry.loadMore')}
            </Button>
          )}
        </>
      )}
      {creating && <NewCoachDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

function NewCoachDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { client } = useSession();
  const lookups = useLookups();
  const institutions = useQuery({
    queryKey: ['registry', 'institutions', 'all'],
    queryFn: () => client.registry.institutions.list({ limit: 200 }),
  });
  const [d, setD] = useState({
    nameEn: '',
    nameHi: '',
    phone: '',
    sex: '' as Sex | '',
    employmentType: 'regular' as EmploymentType,
    experienceYears: '0',
    institutionId: '',
    sportId: '',
    qualification: '',
    createLogin: true,
  });
  const set = (p: Partial<typeof d>) => setD({ ...d, ...p });
  const save = useMutation({
    mutationFn: () =>
      client.registry.coaches.create({
        nameEn: d.nameEn,
        nameHi: d.nameHi || null,
        phone: d.phone,
        sex: (d.sex || 'X') as Sex,
        employmentType: d.employmentType,
        experienceYears: Number(d.experienceYears) || 0,
        institutionId: d.institutionId,
        sportIds: d.sportId ? [d.sportId] : [],
        qualifications: d.qualification ? [{ name: d.qualification }] : [],
        createLogin: d.createLogin,
      }),
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ['registry', 'coaches'] });
      navigate(`/coaches/${r.id}`);
    },
  });
  const errs = problemFields(save.error);
  return (
    <Dialog
      open
      size="lg"
      onOpenChange={(o) => !o && onClose()}
      title={t('registry.coaches.register')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={save.isPending} onClick={() => save.mutate()}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label={t('registry.fields.nameEn')}
          value={d.nameEn}
          onChange={(v) => set({ nameEn: v })}
          error={errs.nameEn}
          required
        />
        <TextField
          label={t('registry.fields.nameHi')}
          value={d.nameHi}
          onChange={(v) => set({ nameHi: v })}
          lang="hi"
        />
        <TextField
          label={t('registry.fields.phone')}
          type="tel"
          value={d.phone}
          onChange={(v) => set({ phone: v })}
          error={errs.phone}
          required
        />
        <SelectField
          label={t('registry.fields.sex')}
          value={d.sex}
          onChange={(v) => set({ sex: v as Sex })}
          placeholder=""
          required
          error={errs.sex}
          options={(['F', 'M', 'X'] as const).map((s) => ({ value: s, label: t(`sex.${s}`) }))}
        />
        <SelectField
          label={t('registry.fields.institution')}
          value={d.institutionId}
          onChange={(v) => set({ institutionId: v })}
          placeholder=""
          required
          error={errs.institutionId}
          options={(institutions.data?.items ?? []).map((i) => ({
            value: i.id,
            label: pick(lang, i.name, i.nameHi),
          }))}
        />
        <SelectField
          label={t('registry.fields.sport')}
          value={d.sportId}
          onChange={(v) => set({ sportId: v })}
          placeholder=""
          required
          error={errs.sportIds}
          options={(lookups.data?.sports ?? []).map((s) => ({
            value: s.id,
            label: pick(lang, s.name, s.nameHi),
          }))}
        />
        <SelectField
          label={t('registry.fields.employment')}
          value={d.employmentType}
          onChange={(v) => set({ employmentType: v as EmploymentType })}
          options={(lookups.data?.employmentTypes ?? []).map((e) => ({
            value: e,
            label: t(`registry.employment.${e}`),
          }))}
        />
        <TextField
          label={t('registry.fields.experience')}
          type="number"
          inputMode="numeric"
          value={d.experienceYears}
          onChange={(v) => set({ experienceYears: v })}
        />
        <TextField
          className="sm:col-span-2"
          label={t('registry.fields.qualification')}
          value={d.qualification}
          onChange={(v) => set({ qualification: v })}
        />
        <div className="sm:col-span-2">
          <Checkbox
            checked={d.createLogin}
            onCheckedChange={(v) => set({ createLogin: v })}
            label={t('registry.coaches.createLogin')}
          />
        </div>
        {save.isError && !Object.keys(errs).length && (
          <p role="alert" className="text-sm text-danger sm:col-span-2">
            {save.error.message}
          </p>
        )}
      </div>
    </Dialog>
  );
}

const JourneyTab = lazy(() => import('./JourneyTab'));
export function CoachProfilePage() {
  const [params, setParams] = useSearchParams();
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const q = useQuery({ queryKey: ['registry', 'coach', id], queryFn: () => client.registry.coaches.get(id) });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const c = q.data;
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs items={[{ label: t('nav.coaches'), to: '/coaches' }, { label: c.humanId }]} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{pick(lang, c.nameEn, c.nameHi)}</h1>
          <p className="mt-1 text-ink-muted">
            <span className="tabular">{c.humanId}</span> ·{' '}
            {pick(lang, c.institutionName, c.institutionNameHi)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can('coach_dev.view') !== undefined && (
            <Link
              to={`/coaches/${c.id}/development`}
              className="inline-flex h-9 items-center rounded-[var(--radius-input)] border border-line px-3 text-sm font-medium hover:bg-sunken"
            >
              {t('registry.coaches.development')}
            </Link>
          )}
          {can('gamification.view') !== undefined && (
            <Link
              to={`/coaches/${c.id}/achievements`}
              className="inline-flex h-9 items-center rounded-[var(--radius-input)] border border-line px-3 text-sm font-medium hover:bg-sunken"
            >
              {t('gamification.open')}
            </Link>
          )}
          {!c.active && <Badge>{t('registry.inactive')}</Badge>}
          {c.hasLogin && <Badge tone="action">{t('registry.coaches.hasLogin')}</Badge>}
        </div>
      </header>
      <Tabs
        label={t('registry.coaches.profile')}
        value={params.get('tab') ?? 'overview'}
        onValueChange={(tab) => setParams((p) => ({ ...Object.fromEntries(p), tab }), { replace: true })}
        items={[
          {
            value: 'overview',
            label: t('registry.tabs.overview'),
            content: (
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader title={t('registry.tabs.overview')} />
                  <CardBody>
                    <dl className="grid gap-3 sm:grid-cols-2">
                      <Fact
                        k={t('registry.fields.sports')}
                        v={c.sports.map((s) => pick(lang, s.name, s.nameHi)).join(', ')}
                      />
                      <Fact
                        k={t('registry.fields.employment')}
                        v={t(`registry.employment.${c.employmentType}`)}
                      />
                      <Fact
                        k={t('registry.fields.experience')}
                        v={t('registry.coaches.years', { n: c.experienceYears })}
                      />
                      <Fact k={t('registry.fields.joinedOn')} v={fmtDate(c.joinedOn)} />
                    </dl>
                    <h3 className="mt-4 text-sm font-medium">{t('registry.fields.qualification')}</h3>
                    <ul className="mt-1 text-sm">
                      {c.qualifications.length ? (
                        c.qualifications.map((x, i) => (
                          <li key={i}>{[x.name, x.issuer, x.year].filter(Boolean).join(' · ')}</li>
                        ))
                      ) : (
                        <li className="text-ink-muted">—</li>
                      )}
                    </ul>
                  </CardBody>
                </Card>
                <Card>
                  <CardHeader title={t('registry.coaches.assignments')} />
                  <CardBody>
                    <ul className="flex flex-col gap-2 text-sm">
                      {c.assignments.map((a) => (
                        <li key={a.id} className="flex justify-between gap-2 border-b border-line pb-2">
                          <span>
                            <Link className="font-medium underline" to={`/squads/${a.squadId}`}>
                              {a.squadName}
                            </Link>{' '}
                            · {a.institutionName}
                          </span>
                          <span className="text-ink-muted tabular">
                            {fmtDate(a.validFrom)} –{' '}
                            {a.validTo ? fmtDate(a.validTo) : t('registry.enrolment.present')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </CardBody>
                </Card>
              </div>
            ),
          },
          {
            value: 'journey',
            label: t('journey.title'),
            content: (
              <Suspense fallback={<Skeleton className="h-48" />}>
                <JourneyTab key={c.id} coach={c} />
              </Suspense>
            ),
          },
          {
            value: 'card',
            label: t('registry.tabs.card'),
            content: <IdCardSection kind="coach" id={c.id} humanId={c.humanId} journeyUrl={c.journeyUrl ?? journeyPath(c.qrPayload)} />,
          },
        ]}
      />
    </div>
  );
}

export function Fact({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-ink-muted">{k}</dt>
      <dd className="mt-0.5">{v || '—'}</dd>
    </div>
  );
}
