import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Medal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Board, BoardEntry, BoardQuery, BoardScopeLevel } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/states';
import { cn } from '../../lib/cn';
import { fmtDate } from '../../lib/format';
import { useSession } from '../../lib/session';
import { SelectField } from '../registry/form';
import { pick, useLang, useLookups } from '../registry/shared';
import { fmtValue, median } from './shared';

/**
 * Leaderboards with their safeguards on view: one sport, age category and sex per board, the formula, the
 * minimum participants and shared ranks. An athlete's board is always their own group; staff choose it.
 */
export function Leaderboards({ athlete }: { athlete: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const lookups = useLookups();
  const defs = useQuery({
    queryKey: ['gamification', 'boards'],
    queryFn: () => client.gamification.boards(),
  });
  const [code, setCode] = useState('');
  const [q, setQ] = useState<BoardQuery>({});
  if (defs.isPending) return <Skeleton className="h-64" />;
  if (defs.isError) return <ErrorState error={defs.error} onRetry={() => void defs.refetch()} />;
  const boards = defs.data.boards;
  if (!boards.length) return <EmptyState>{t('gamification.boards.none')}</EmptyState>;
  const def = boards.find((b) => b.code === code) ?? boards[0]!;
  const level = q.scopeLevel && def.scopeLevels.includes(q.scopeLevel) ? q.scopeLevel : def.scopeLevels[0]!;
  const needsCategory = !athlete && def.subjectType === 'athlete';
  const ready = !needsCategory || (q.sportId && q.ageCategory && q.sex);
  const set = (k: keyof BoardQuery) => (v: string) => setQ((x) => ({ ...x, [k]: v || undefined }));
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SelectField
          label={t('gamification.boards.choose')}
          value={def.code}
          onChange={setCode}
          options={boards.map((b) => ({ value: b.code, label: pick(lang, b.nameEn, b.nameHi) }))}
        />
        {def.scopeLevels.length > 1 && (
          <SelectField
            label={t('gamification.boards.scope')}
            value={level}
            onChange={(v) => setQ((x) => ({ ...x, scopeLevel: v as BoardScopeLevel }))}
            options={def.scopeLevels.map((l) => ({
              value: l,
              label: t(`gamification.boards.scopeLevel.${l}`),
            }))}
          />
        )}
        {!athlete && level === 'district' && (
          <SelectField
            label={t('registry.fields.district', { defaultValue: 'District' })}
            value={q.scopeId ?? ''}
            onChange={set('scopeId')}
            placeholder="—"
            options={(lookups.data?.districts ?? []).map((d) => ({
              value: d.id,
              label: pick(lang, d.name, d.nameHi),
            }))}
          />
        )}
        {needsCategory && (
          <>
            <SelectField
              label={t('gamification.boards.sport')}
              value={q.sportId ?? ''}
              onChange={set('sportId')}
              placeholder="—"
              options={(lookups.data?.sports ?? []).map((s) => ({
                value: s.id,
                label: pick(lang, s.name, s.nameHi),
              }))}
            />
            <SelectField
              label={t('gamification.boards.ageCategory')}
              value={q.ageCategory ?? ''}
              onChange={set('ageCategory')}
              placeholder="—"
              options={defs.data.ageCategories.map((c) => ({ value: c, label: c }))}
            />
            <SelectField
              label={t('gamification.boards.sex')}
              value={q.sex ?? ''}
              onChange={set('sex')}
              placeholder="—"
              options={(['F', 'M'] as const).map((s) => ({
                value: s,
                label: t(`gamification.boards.sexes.${s}`),
              }))}
            />
          </>
        )}
      </div>
      <p className="text-sm text-ink-muted">{t(`gamification.formula.${def.measure}`)}</p>
      {ready ? (
        <BoardView code={def.code} q={{ ...q, scopeLevel: level }} athlete={athlete} />
      ) : (
        <EmptyState>{t('gamification.boards.chooseCategory')}</EmptyState>
      )}
    </div>
  );
}

function BoardView({ code, q, athlete }: { code: string; q: BoardQuery; athlete: boolean }) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const board = useQuery({
    queryKey: ['gamification', 'board', code, q],
    queryFn: () => client.gamification.board(code, athlete ? { scopeLevel: q.scopeLevel } : q),
  });
  if (board.isPending) return <Skeleton className="h-64" />;
  if (board.isError) return <ErrorState error={board.error} onRetry={() => void board.refetch()} />;
  const b = board.data;
  return (
    <Card>
      <CardHeader
        title={pick(lang, b.definition.nameEn, b.definition.nameHi)}
        description={`${t('gamification.boards.period', { from: fmtDate(b.period.from), to: fmtDate(b.period.to) })} · ${t('gamification.boards.participants', { count: b.participants })}`}
      />
      <CardBody className="flex flex-col gap-3">
        <p className="text-xs text-ink-muted">
          {t('gamification.boards.fairness')}
          {b.definition.verifiedOnly && ` ${t('gamification.boards.verifiedOnly')}`}
        </p>
        {b.hidden ? (
          <EmptyState>
            {t('gamification.boards.hidden', { min: b.definition.minParticipants, count: b.participants })}
          </EmptyState>
        ) : b.distribution ? (
          <CoachSelfView b={b} />
        ) : b.entries.length === 0 ? (
          <EmptyState>{t('gamification.boards.empty')}</EmptyState>
        ) : (
          <BoardTable b={b} />
        )}
      </CardBody>
    </Card>
  );
}

function BoardTable({ b }: { b: Board }) {
  const { t } = useTranslation();
  const rows = b.self ? [...b.entries, b.self] : b.entries;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-ink-muted">
          <tr>
            <th scope="col" className="py-1.5 pe-3 font-medium">
              {t('gamification.boards.rank')}
            </th>
            <th scope="col" className="py-1.5 pe-3 font-medium">
              {t('gamification.boards.name')}
            </th>
            <th scope="col" className="py-1.5 pe-3 text-end font-medium">
              {t('gamification.boards.value')}
            </th>
            <th scope="col" className="py-1.5 font-medium">
              {t('gamification.boards.context')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((e, i) => (
            <Row key={`${e.rank}-${e.name}-${i}`} e={e} b={b} gap={!!b.self && e === b.self} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ e, b, gap }: { e: BoardEntry; b: Board; gap: boolean }) {
  const { t } = useTranslation();
  return (
    <tr className={cn(e.isSelf && 'bg-action-soft', gap && 'border-t-2 border-dashed')}>
      <td className="scoreboard py-1.5 pe-3">
        <span className={cn('inline-flex min-w-8 items-center gap-1', e.rank <= 3 && 'font-bold text-insight')}>
          {e.rank <= 3 && <Medal aria-hidden className="size-4" />}
          {e.rank}
        </span>
        {e.tied && <span className="ms-1 text-xs text-ink-muted">({t('gamification.boards.tied')})</span>}
      </td>
      <td className="py-1.5 pe-3">
        {e.name}
        {e.isSelf && (
          <Badge tone="action" className="ms-2">
            {t('gamification.boards.you')}
          </Badge>
        )}
      </td>
      <td className="scoreboard py-1.5 pe-3 text-end">
        {fmtValue(e.value, b.decimals)} {b.unit}
        {e.lower != null && e.upper != null && (
          <span className="block text-xs text-ink-muted">
            {t('gamification.boards.interval', {
              lower: fmtValue(e.lower, b.decimals),
              upper: fmtValue(e.upper, b.decimals),
            })}
          </span>
        )}
      </td>
      <td className="py-1.5">
        <span className="flex flex-wrap gap-1">
          {e.context.relativeAgeQuarter != null && (
            <Badge>{t('gamification.boards.rq', { q: e.context.relativeAgeQuarter })}</Badge>
          )}
          {e.context.maturityCategory && (
            <Badge>
              {t(`gamification.boards.maturity.${e.context.maturityCategory}`, {
                defaultValue: e.context.maturityCategory,
              })}
            </Badge>
          )}
        </span>
      </td>
    </tr>
  );
}

/** What a coach sees on a coach board (D5): their own place and the anonymous spread of the others. */
function CoachSelfView({ b }: { b: Board }) {
  const { t } = useTranslation();
  const own = b.entries[0];
  const xs = b.distribution ?? [];
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="text-base font-medium">
        {own
          ? t('gamification.boards.yourRank', { rank: own.rank, count: b.participants })
          : t('gamification.boards.notRanked')}
      </p>
      {xs.length > 0 && (
        <p>
          {t('gamification.boards.spread', {
            max: fmtValue(Math.max(...xs), b.decimals),
            median: fmtValue(median(xs) ?? 0, b.decimals),
            min: fmtValue(Math.min(...xs), b.decimals),
          })}
        </p>
      )}
      <p className="text-xs text-ink-muted">{t('gamification.boards.coachNote')}</p>
    </div>
  );
}
