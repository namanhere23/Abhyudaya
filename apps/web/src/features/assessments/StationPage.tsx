import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { Check, CircleSlash } from 'lucide-react';
import type { StationAthlete, StationView, TestDefinition } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Input } from '../../components/ui/fields';
import { Tabs } from '../../components/ui/Tabs';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { cn } from '../../lib/cn';
import { useSession } from '../../lib/session';
import { SelectField } from '../registry/form';
import { pick, problemFields, todayIso, useLang } from '../registry/shared';
import { EventControls } from './EventControls';
import { ResultEntry, type ResultDraft } from './ResultEntry';
import { ReviewGrid } from './ReviewGrid';
import { fmtValue, useTestName } from './shared';

/** The tests anyone on this test day takes, in library order. */
export function stationTests(station: StationView): TestDefinition[] {
  const used = new Set(station.batteries.flatMap((b) => b.tests));
  return station.tests.filter((t) => used.has(t.testCode));
}

/** Athletes whose battery includes the test. */
export function takersOf(station: StationView, testCode: string): StationAthlete[] {
  const byId = new Map(station.batteries.map((b) => [b.id, b.tests]));
  return station.athletes.filter((a) => a.batteryId && byId.get(a.batteryId)?.includes(testCode));
}

/** Finds an athlete by a typed or scanned ID (the card QR carries the State Athlete ID) or by name. */
export function findAthlete(athletes: StationAthlete[], q: string): StationAthlete | undefined {
  const s = q.trim().toUpperCase();
  if (!s) return undefined;
  return (
    athletes.find((a) => s.includes(a.humanId.toUpperCase())) ??
    athletes.find((a) => a.humanId.toUpperCase().endsWith(s.replace(/\s/g, ''))) ??
    athletes.find((a) => a.nameEn.toUpperCase().includes(s) || (a.nameHi ?? '').includes(q.trim()))
  );
}

/** The test station (FR-ASM-02): protocol, athlete queue, fast entry with instant checks, and review. */
export function StationPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { client, can } = useSession();
  const lang = useLang();
  const testName = useTestName();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['assessment', 'station', id],
    queryFn: () => client.assessment.events.station(id),
  });
  const [testCode, setTestCode] = useState('');
  const [athleteId, setAthleteId] = useState('');
  const [find, setFind] = useState('');

  const tests = useMemo(() => (q.data ? stationTests(q.data) : []), [q.data]);
  const test = tests.find((x) => x.testCode === testCode) ?? tests[0];
  const takers = useMemo(() => (q.data && test ? takersOf(q.data, test.testCode) : []), [q.data, test]);
  const athlete = takers.find((a) => a.id === athleteId);

  const save = useMutation({
    mutationFn: (d: ResultDraft) => {
      const ev = q.data!.event;
      const today = todayIso();
      const measuredOn = ev.heldOn ?? (ev.scheduledOn < today ? ev.scheduledOn : today);
      return client.assessment.results.record({ ...d, eventId: ev.id, measuredOn });
    },
    onSuccess: async (r, d) => {
      const a = takers.find((x) => x.id === d.athleteId)!;
      toast({
        tone: 'success',
        message:
          r.value === null
            ? t('assessment.station.savedStatus', {
                name: pick(lang, a.nameEn, a.nameHi),
                status: t(`assessment.station.resultStatus.${r.status}`),
              })
            : t('assessment.station.saved', {
                name: pick(lang, a.nameEn, a.nameHi),
                value: `${fmtValue(r.value, test!.decimals)} ${test!.unit}`,
              }),
      });
      const next = takers.find((x) => x.canRecord && x.id !== a.id && !x.results[test!.testCode]);
      setAthleteId(next?.id ?? '');
      await qc.invalidateQueries({ queryKey: ['assessment', 'station', id] });
    },
    onError: (err) => {
      const field = Object.values(problemFields(err))[0];
      toast({ tone: 'error', message: field ?? err.message });
    },
  });

  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const station = q.data;
  const ev = station.event;
  const open = ev.status === 'planned' || ev.status === 'in_progress';
  const mayEnter = can('results.enter') !== undefined;
  const done = test ? takers.filter((a) => a.results[test.testCode]).length : 0;

  const entry = (
    <div className="grid gap-4 lg:grid-cols-[minmax(16rem,22rem)_1fr]">
      <Card>
        <CardHeader
          title={t('assessment.station.queue')}
          description={t('assessment.station.queueDone', { done, total: takers.length })}
        />
        <CardBody className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t('assessment.station.find')}</span>
            <Input
              value={find}
              placeholder="UPA-…"
              onChange={(e) => setFind(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const hit = findAthlete(takers, find);
                if (hit) {
                  setAthleteId(hit.id);
                  setFind('');
                } else toast({ tone: 'error', message: t('assessment.station.notFound', { q: find }) });
              }}
            />
            <span className="text-xs text-ink-muted">{t('assessment.station.findHint')}</span>
          </label>
          <ul className="flex max-h-[60dvh] flex-col divide-y divide-line overflow-y-auto">
            {takers.map((a) => {
              const r = test ? a.results[test.testCode] : undefined;
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setAthleteId(a.id)}
                    aria-current={a.id === athleteId ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 px-2 py-2 text-start text-sm hover:bg-sunken',
                      a.id === athleteId && 'bg-action-soft',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{pick(lang, a.nameEn, a.nameHi)}</span>
                      <span className="block text-xs text-ink-muted tabular">{a.humanId}</span>
                    </span>
                    {!a.canRecord ? (
                      <CircleSlash
                        aria-label={t('assessment.station.noConsent')}
                        className="size-4 text-danger"
                      />
                    ) : r ? (
                      <span className="flex items-center gap-1 tabular">
                        <Check aria-hidden className="size-4 text-good" />
                        {r.value === null
                          ? t(`assessment.station.resultStatus.${r.status}`)
                          : fmtValue(r.value, test!.decimals)}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </CardBody>
      </Card>
      <Card>
        <CardHeader
          title={athlete ? pick(lang, athlete.nameEn, athlete.nameHi) : t('assessment.station.title')}
          description={athlete ? `${athlete.humanId} · ${athlete.age.toFixed(1)}` : undefined}
        />
        <CardBody>
          {!athlete ? (
            <p className="text-ink-muted">{t('assessment.station.pick')}</p>
          ) : !athlete.canRecord ? (
            <p className="font-medium text-danger">{t('assessment.station.noConsent')}</p>
          ) : !open ? (
            <p className="text-ink-muted">{t('assessment.station.closed')}</p>
          ) : !mayEnter ? (
            <p className="text-ink-muted">{t('assessment.station.readOnly')}</p>
          ) : (
            <ResultEntry
              key={`${athlete.id}:${test!.testCode}:${athlete.results[test!.testCode]?.id ?? ''}`}
              station={station}
              test={test!}
              athlete={athlete}
              saving={save.isPending}
              onSave={(d) => save.mutate(d)}
            />
          )}
        </CardBody>
      </Card>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <EventControls event={ev} />
      {!tests.length ? (
        <EmptyState>{t('assessment.station.nothingToTest')}</EmptyState>
      ) : (
        <Tabs
          label={t('assessment.station.title')}
          items={[
            {
              value: 'station',
              label: t('assessment.station.title'),
              content: (
                <div className="flex flex-col gap-4 pt-4">
                  <SelectField
                    className="max-w-sm"
                    label={t('assessment.station.test')}
                    value={test!.testCode}
                    onChange={(v) => {
                      setTestCode(v);
                      setAthleteId('');
                    }}
                    options={tests.map((x) => ({ value: x.testCode, label: testName(x) }))}
                  />
                  <ProtocolCard test={test!} />
                  {entry}
                </div>
              ),
            },
            {
              value: 'review',
              label: t('assessment.review.title'),
              content: (
                <div className="pt-4">
                  <ReviewGrid station={station} tests={tests} />
                </div>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}

function ProtocolCard({ test }: { test: TestDefinition }) {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <Card>
      <CardBody className="flex flex-col gap-2 text-sm">
        <p className="max-w-[75ch]">{pick(lang, test.protocolEn, test.protocolHi)}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-ink-muted">
          <li>{t('assessment.station.attempts', { count: test.attempts })}</li>
          <li>{t(`assessment.station.rule.${test.scoringRule}`)}</li>
          <li>{t('assessment.station.unit', { unit: test.unit })}</li>
          <li>
            {test.direction === 'lower'
              ? t('assessment.station.lowerBetter')
              : t('assessment.station.higherBetter')}
          </li>
          {test.equipment && <li>{t('assessment.station.equipment', { value: test.equipment })}</li>}
        </ul>
      </CardBody>
    </Card>
  );
}
