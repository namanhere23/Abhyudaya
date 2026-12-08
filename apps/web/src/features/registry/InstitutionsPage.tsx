import { ResultBreakdown } from '../../components/data/ResultBreakdown';
import { useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus, Trash2 } from 'lucide-react';
import type { InstitutionProfile, InstitutionRow } from '@khel/api-client';
import type { FacilityCondition, InstitutionType } from '@khel/core';
import { DataTable } from '../../components/data/DataTable';
import { FilterBar, useFilters, type FilterSpec } from '../../components/data/FilterBar';
import { Button, IconButton } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Breadcrumbs } from '../../components/ui/misc';
import { Tabs } from '../../components/ui/Tabs';
import { ErrorState, Skeleton } from '../../components/ui/states';
import { useToast } from '../../components/ui/Toast';
import { fmtNumber } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField, TextField } from './form';
import { PageHeader, pick, useLang, useLookups } from './shared';

/** Institutions in scope with their Facility Index (FR-REG-06, PRD §7 facility readiness). */
export function InstitutionsPage() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const { client } = useSession();
  const lookups = useLookups();
  const specs: FilterSpec[] = useMemo(
    () => [
      { key: 'q', label: t('registry.institutions.search'), type: 'search' },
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
        key: 'type',
        label: t('registry.fields.type'),
        type: 'select',
        options: (lookups.data?.institutionTypes ?? []).map((x) => ({
          value: x,
          label: t(`registry.institutionType.${x}`),
        })),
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
    ],
    [t, lang, lookups.data],
  );
  const f = useFilters(specs);
  const query = {
    q: f.q || undefined,
    districtId: f.districtId || undefined,
    type: (f.type || undefined) as InstitutionType | undefined,
    sportId: f.sportId || undefined,
    limit: 100,
  };
  const list = useInfiniteQuery({
    queryKey: ['registry', 'institutions', query],
    queryFn: ({ pageParam }) =>
      client.registry.institutions.list({ ...query, cursor: pageParam ?? undefined }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const columns = useMemo<ColumnDef<InstitutionRow, unknown>[]>(
    () => [
      {
        id: 'name',
        accessorFn: (i) => pick(lang, i.name, i.nameHi),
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
        id: 'type',
        accessorFn: (i) => t(`registry.institutionType.${i.type}`),
        header: t('registry.fields.type'),
      },
      {
        id: 'district',
        accessorFn: (i) => pick(lang, i.districtName, i.districtNameHi),
        header: t('registry.fields.district'),
      },
      { accessorKey: 'athleteCount', header: t('nav.athletes'), meta: { numeric: true } },
      { accessorKey: 'coachCount', header: t('nav.coaches'), meta: { numeric: true } },
      {
        accessorKey: 'facilityIndex',
        header: t('registry.facilities.index'),
        meta: { numeric: true },
        cell: (c) => (c.getValue() === null ? '—' : fmtNumber(c.getValue() as number)),
      },
    ],
    [t, lang],
  );
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('nav.institutions')} intro={t('registry.institutions.intro')} />
      <ResultBreakdown title={t('pageHighlights.byPlace')} labels={rows.map((p) => t(`registry.institutionType.${p.type}`))} />
      <FilterBar specs={specs} />
      {list.isPending ? (
        <Skeleton className="h-80" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          caption={t('nav.institutions')}
          getRowId={(i) => i.id}
          onRowClick={(i) => navigate(`/institutions/${i.id}`)}
          empty={t('common.noResults')}
        />
      )}
    </div>
  );
}

export function InstitutionPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const lang = useLang();
  const { client, can } = useSession();
  const lookups = useLookups();
  const q = useQuery({
    queryKey: ['registry', 'institution', id],
    queryFn: () => client.registry.institutions.get(id),
  });
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const inst = q.data;
  const sportName = (sportId: string) => {
    const s = lookups.data?.sports.find((x) => x.id === sportId);
    return s ? pick(lang, s.name, s.nameHi) : '';
  };
  const typeName = (code: string) => {
    const f = lookups.data?.facilityTypes.find((x) => x.code === code);
    return f ? pick(lang, f.name, f.nameHi) : code;
  };
  return (
    <div className="flex flex-col gap-5">
      <Breadcrumbs items={[{ label: t('nav.institutions'), to: '/institutions' }, { label: inst.humanId }]} />
      <header>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{pick(lang, inst.name, inst.nameHi)}</h1>
        <p className="mt-1 text-ink-muted">
          <span className="tabular">{inst.humanId}</span> · {t(`registry.institutionType.${inst.type}`)} ·{' '}
          {pick(lang, inst.districtName, inst.districtNameHi)}
        </p>
      </header>
      <Tabs
        label={t('registry.institutions.profile')}
        items={[
          {
            value: 'facilities',
            label: t('nav.facilities'),
            content: (
              <div className="flex flex-col gap-4">
                <Card>
                  <CardHeader
                    title={t('registry.facilities.index')}
                    description={t('registry.facilities.indexIntro')}
                  />
                  <CardBody className="flex flex-col gap-4">
                    {inst.facilityIndex.map((fi) => (
                      <div key={fi.sportId}>
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-medium">{sportName(fi.sportId)}</span>
                          <span className="tabular">
                            {fi.index === null ? '—' : `${fmtNumber(fi.index)} / 100`}
                          </span>
                        </div>
                        {fi.index !== null && (
                          <div
                            role="meter"
                            aria-label={t('registry.facilities.indexFor', { sport: sportName(fi.sportId) })}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(fi.index)}
                            className="mt-1 h-2 overflow-hidden rounded-full bg-sunken"
                          >
                            <div
                              className="h-full rounded-full bg-action"
                              style={{ width: `${fi.index}%` }}
                            />
                          </div>
                        )}
                        {fi.missing.length > 0 && (
                          <p className="mt-1 text-sm text-ink-muted">
                            {t('registry.facilities.missing', { list: fi.missing.map(typeName).join(', ') })}
                          </p>
                        )}
                      </div>
                    ))}
                  </CardBody>
                </Card>
                <FacilityEditor institution={inst} canEdit={can('facilities.manage') !== undefined} />
              </div>
            ),
          },
          {
            value: 'squads',
            label: t('nav.squads'),
            content: (
              <Card>
                <CardHeader title={t('nav.squads')} />
                <CardBody>
                  <ul className="divide-y divide-line">
                    {inst.squads.map((s) => (
                      <li key={s.id} className="flex justify-between gap-2 py-2">
                        <Link className="font-medium underline" to={`/squads/${s.id}`}>
                          {s.name}
                        </Link>
                        <span className="text-sm text-ink-muted">
                          {t('registry.athleteCount', { count: s.athleteCount })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            ),
          },
        ]}
      />
    </div>
  );
}

type FacilityLine = {
  facilityTypeCode: string;
  count: string;
  condition: FacilityCondition;
  lastInspectedOn: string;
};

/** Replaces the inventory in one save; each changed condition or date is kept as an inspection. */
function FacilityEditor({ institution, canEdit }: { institution: InstitutionProfile; canEdit: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const lookups = useLookups();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const initial = (): FacilityLine[] =>
    institution.facilities.map((f) => ({
      facilityTypeCode: f.facilityTypeCode,
      count: String(f.count),
      condition: f.condition,
      lastInspectedOn: f.lastInspectedOn ?? '',
    }));
  const [lines, setLines] = useState<FacilityLine[]>(initial);
  const [editing, setEditing] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      client.registry.institutions.setFacilities(
        institution.id,
        lines
          .filter((l) => l.facilityTypeCode)
          .map((l) => ({
            facilityTypeCode: l.facilityTypeCode,
            count: Number(l.count) || 0,
            condition: l.condition,
            lastInspectedOn: l.lastInspectedOn || null,
          })),
      ),
    onSuccess: (data) => {
      qc.setQueryData(['registry', 'institution', institution.id], data);
      setEditing(false);
      toast({ message: t('registry.facilities.saved'), tone: 'success' });
    },
  });
  const typeOptions = (lookups.data?.facilityTypes ?? []).map((f) => ({
    value: f.code,
    label: pick(lang, f.name, f.nameHi),
  }));
  const conditions = (lookups.data?.facilityConditions ?? []).map((c) => ({
    value: c,
    label: t(`registry.facilities.condition.${c}`),
  }));
  const upd = (i: number, p: Partial<FacilityLine>) =>
    setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return (
    <Card>
      <CardHeader
        title={t('registry.facilities.inventory')}
        actions={
          canEdit &&
          (editing ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setLines(initial());
                  setEditing(false);
                }}
              >
                {t('common.cancel')}
              </Button>
              <Button size="sm" loading={save.isPending} onClick={() => save.mutate()}>
                {t('common.save')}
              </Button>
            </>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              {t('common.edit')}
            </Button>
          ))
        }
      />
      <CardBody>
        {!editing ? (
          <ul className="divide-y divide-line">
            {institution.facilities.map((f) => (
              <li key={f.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span className="font-medium">
                  {pick(lang, f.name, f.nameHi)} × {f.count}
                </span>
                <span className="text-ink-muted">{t(`registry.facilities.condition.${f.condition}`)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col gap-3">
            {lines.map((l, i) => (
              <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_6rem_9rem_10rem_auto]">
                <SelectField
                  label={t('registry.facilities.type')}
                  value={l.facilityTypeCode}
                  onChange={(v) => upd(i, { facilityTypeCode: v })}
                  options={typeOptions}
                  placeholder=""
                />
                <TextField
                  label={t('registry.facilities.count')}
                  type="number"
                  value={l.count}
                  onChange={(v) => upd(i, { count: v })}
                />
                <SelectField
                  label={t('registry.facilities.conditionLabel')}
                  value={l.condition}
                  onChange={(v) => upd(i, { condition: v as FacilityCondition })}
                  options={conditions}
                />
                <TextField
                  label={t('registry.facilities.inspected')}
                  type="date"
                  value={l.lastInspectedOn}
                  onChange={(v) => upd(i, { lastInspectedOn: v })}
                />
                <IconButton
                  label={t('common.delete')}
                  onClick={() => setLines(lines.filter((_, j) => j !== i))}
                >
                  <Trash2 aria-hidden className="size-4" />
                </IconButton>
              </div>
            ))}
            <Button
              size="sm"
              variant="ghost"
              className="self-start"
              icon={<Plus aria-hidden className="size-4" />}
              onClick={() =>
                setLines([
                  ...lines,
                  { facilityTypeCode: '', count: '1', condition: 'good', lastInspectedOn: '' },
                ])
              }
            >
              {t('registry.facilities.add')}
            </Button>
            {save.isError && (
              <p role="alert" className="text-sm text-danger">
                {save.error.message}
              </p>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
