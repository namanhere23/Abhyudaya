import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { MEDALS, uuidv7, type Medal } from '@khel/core';
import type { CompetitionDetail } from '@khel/api-client';
import { Button } from '../../components/ui/Button';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Input, Select } from '../../components/ui/fields';
import { useToast } from '../../components/ui/Toast';
import { ErrorState } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { pick, useLang } from '../registry/shared';
import { AthletePicker, useSportEvents, type PickedAthlete } from './shared';

interface Row {
  key: string;
  athlete: PickedAthlete | null;
  eventId: string;
  ageCategory: string;
  performance: string;
  rank: string;
  medal: Medal | '';
}

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

/** A grid of results saved together (FR-CMP-02): all rows are kept, or none and the failing row is named. */
export function ResultGrid({
  competition: c,
  onDone,
}: {
  competition: CompetitionDetail;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const events = useSportEvents(c.sportId);
  const blank = (): Row => ({
    key: uuidv7(),
    athlete: null,
    eventId: events.data?.length === 1 ? events.data[0]!.id : '',
    ageCategory: c.ageCategories.length === 1 ? c.ageCategories[0]! : '',
    performance: '',
    rank: '',
    medal: '',
  });
  const [rows, setRows] = useState<Row[]>(() => [blank()]);
  const [tried, setTried] = useState(false);
  const patch = (key: string, p: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const bad = (r: Row) =>
    !r.athlete ||
    !r.eventId ||
    (num(r.performance) === null && num(r.rank) === null) ||
    Number.isNaN(num(r.performance)) ||
    Number.isNaN(num(r.rank));
  const save = useMutation({
    mutationFn: () =>
      client.competitions.results.batch(
        c.id,
        rows.map((r) => ({
          id: uuidv7(),
          competitionId: c.id,
          athleteId: r.athlete!.id,
          eventId: r.eventId,
          ageCategory: r.ageCategory || null,
          round: 'final',
          performance: num(r.performance),
          rank: num(r.rank),
          medal: r.medal || null,
        })),
      ),
    onSuccess: async (out) => {
      toast({ tone: 'success', message: t('competition.results.saved', { count: out.created }) });
      await qc.invalidateQueries({ queryKey: ['competitions'] });
      onDone();
    },
  });
  return (
    <Card>
      <CardHeader title={t('competition.results.enter')} description={t('competition.results.gridHint')} />
      <CardBody className="flex flex-col gap-3">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-ink-muted">
              <tr>
                <th className="px-1 py-2 text-start font-medium">{t('competition.results.athlete')}</th>
                <th className="px-1 py-2 text-start font-medium">{t('competition.results.event')}</th>
                {c.ageCategories.length > 0 && (
                  <th className="px-1 py-2 text-start font-medium">{t('competition.results.ageCategory')}</th>
                )}
                <th className="px-1 py-2 text-start font-medium">{t('competition.results.performance')}</th>
                <th className="px-1 py-2 text-start font-medium">{t('competition.results.rank')}</th>
                <th className="px-1 py-2 text-start font-medium">{t('competition.results.medal')}</th>
                <th className="px-1 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const unit = events.data?.find((e) => e.id === r.eventId)?.unit;
                const invalid = tried && bad(r);
                return (
                  <tr
                    key={r.key}
                    className={invalid ? 'bg-danger/5' : undefined}
                    aria-invalid={invalid || undefined}
                  >
                    <td className="px-1 py-1 align-top">
                      <AthletePicker
                        label={`${t('competition.results.athlete')} ${i + 1}`}
                        sportId={c.sportId}
                        value={r.athlete}
                        onChange={(a) => patch(r.key, { athlete: a })}
                      />
                    </td>
                    <td className="px-1 py-1 align-top">
                      <Select
                        aria-label={`${t('competition.results.event')} ${i + 1}`}
                        value={r.eventId}
                        onChange={(e) => patch(r.key, { eventId: e.target.value })}
                      >
                        <option value="" />
                        {(events.data ?? []).map((e) => (
                          <option key={e.id} value={e.id}>
                            {pick(lang, e.name, e.nameHi)}
                          </option>
                        ))}
                      </Select>
                    </td>
                    {c.ageCategories.length > 0 && (
                      <td className="px-1 py-1 align-top">
                        <Select
                          aria-label={`${t('competition.results.ageCategory')} ${i + 1}`}
                          value={r.ageCategory}
                          onChange={(e) => patch(r.key, { ageCategory: e.target.value })}
                        >
                          <option value="" />
                          {c.ageCategories.map((a) => (
                            <option key={a}>{a}</option>
                          ))}
                        </Select>
                      </td>
                    )}
                    <td className="px-1 py-1 align-top">
                      <Input
                        className="w-28"
                        inputMode="decimal"
                        aria-label={`${t('competition.results.performance')} ${i + 1}${unit ? ` (${unit})` : ''}`}
                        placeholder={unit}
                        value={r.performance}
                        onChange={(e) => patch(r.key, { performance: e.target.value })}
                      />
                    </td>
                    <td className="px-1 py-1 align-top">
                      <Input
                        className="w-20"
                        inputMode="numeric"
                        aria-label={`${t('competition.results.rank')} ${i + 1}`}
                        value={r.rank}
                        onChange={(e) => patch(r.key, { rank: e.target.value })}
                      />
                    </td>
                    <td className="px-1 py-1 align-top">
                      <Select
                        aria-label={`${t('competition.results.medal')} ${i + 1}`}
                        value={r.medal}
                        onChange={(e) => patch(r.key, { medal: e.target.value as Medal | '' })}
                      >
                        <option value="">{t('competition.medal.none')}</option>
                        {MEDALS.map((m) => (
                          <option key={m} value={m}>
                            {t(`competition.medal.${m}`)}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-1 py-1 align-top">
                      {rows.length > 1 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                        >
                          {t('competition.results.removeRow')}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {save.isError && <ErrorState error={save.error} />}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setRows((rs) => [...rs, blank()])}>
            {t('competition.results.addRow')}
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              setTried(true);
              if (!rows.some(bad)) save.mutate();
            }}
          >
            {t('competition.results.saveAll')}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
