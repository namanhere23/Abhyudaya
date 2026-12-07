import { useTranslation } from 'react-i18next';
import type { Makeup, MakeupDimension, MakeupRow, TalentComponents } from '@khel/api-client';
import { Card, CardBody, CardHeader } from '../../components/ui/Card';
import { Badge } from '../../components/ui/StatusChip';
import { pick, useLang, useLookups } from '../registry/shared';

/** One decimal, Indian grouping; a dash when missing. */
export const fmt1 = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : (Math.round(v * 10) / 10).toLocaleString('en-IN');

/** The signal with its uncertainty range on a 0–100 track, so a narrow lead is not read as certainty. */
export function SignalRange({
  signal,
  lower,
  upper,
}: {
  signal: number | null;
  lower: number | null;
  upper: number | null;
}) {
  const { t } = useTranslation();
  if (signal === null) return <span className="text-sm text-ink-muted">{t('talent.noSignal')}</span>;
  const label = t('talent.signalRange', { signal: fmt1(signal), lower: fmt1(lower), upper: fmt1(upper) });
  return (
    <span className="flex min-w-32 flex-col gap-1" title={label}>
      <span className="text-sm text-ink tabular">
        <span className="font-semibold">{fmt1(signal)}</span>
        <span className="text-xs text-ink-muted">{` (${fmt1(lower)}–${fmt1(upper)})`}</span>
      </span>
      <span role="img" aria-label={label} className="relative h-1.5 w-full rounded-full bg-sunken">
        <span
          className="absolute h-1.5 rounded-full bg-action/30"
          style={{
            insetInlineStart: `${lower ?? signal}%`,
            width: `${Math.max(1, (upper ?? signal) - (lower ?? signal))}%`,
          }}
        />
        <span
          className="absolute -top-0.5 size-2.5 -translate-x-1/2 rounded-full border-2 border-surface bg-action rtl:translate-x-1/2"
          style={{ insetInlineStart: `${signal}%` }}
        />
      </span>
    </span>
  );
}

export function FlagBadges({ flags }: { flags: string[] }) {
  const { t } = useTranslation();
  if (!flags.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {flags.map((f) => (
        <Badge key={f} tone="insight">
          {t(`talent.flag.${f}`, { defaultValue: f })}
        </Badge>
      ))}
    </span>
  );
}

/** Performance, progress and competition parts of the signal. */
export function ComponentList({ components }: { components: TalentComponents }) {
  const { t } = useTranslation();
  return (
    <span className="flex flex-col text-xs text-ink-muted tabular">
      {(['performance', 'progress', 'competition'] as const).map((k) => (
        <span key={k}>{`${t(`talent.component.${k}`)} ${fmt1(components[k])}`}</span>
      ))}
    </span>
  );
}

/** Relative age quarter, maturity and training age: the context reviewers weigh against the signal. */
export function ContextLine({
  quarter,
  maturity,
  trainingAge,
}: {
  quarter: number | null;
  maturity: string | null;
  trainingAge: number | null;
}) {
  const { t } = useTranslation();
  const parts = [
    quarter !== null ? t('talent.relativeAge', { quarter }) : null,
    maturity ? t(`analytics.maturity.${maturity}`, { defaultValue: maturity }) : null,
    trainingAge !== null ? t('talent.trainingAge', { years: fmt1(trainingAge) }) : null,
  ].filter(Boolean);
  return <span className="text-xs text-ink-muted">{parts.length ? parts.join(' · ') : '—'}</span>;
}

const DIMENSIONS: MakeupDimension[] = ['sex', 'district', 'relativeAgeQuarter', 'maturity'];

/** A make-up key in words: sex, district name, birth quarter or maturity band. */
export function useMakeupLabel() {
  const { t } = useTranslation();
  const lang = useLang();
  const lookups = useLookups();
  return (dim: MakeupDimension, key: string) => {
    if (key === 'unknown') return t('talent.makeup.unknown');
    if (dim === 'sex') return t(`sex.${key}`, { defaultValue: key });
    if (dim === 'relativeAgeQuarter') return t('talent.relativeAge', { quarter: key.replace(/^Q/, '') });
    if (dim === 'maturity') return t(`analytics.maturity.${key}`, { defaultValue: key });
    const d = lookups.data?.districts.find((x) => x.id === key);
    return d ? pick(lang, d.name, d.nameHi) : key;
  };
}

/**
 * Who is on the list compared with who was eligible (FR-TAL-05): paired bars per group, pool share in a
 * neutral tone and list share in the action colour, with the gap in percentage points.
 */
export function MakeupCard({ data, note }: { data: Makeup; note?: string }) {
  const { t } = useTranslation();
  const label = useMakeupLabel();
  return (
    <Card aria-labelledby="makeup-title">
      <CardHeader
        title={<span id="makeup-title">{t('talent.makeup.title')}</span>}
        description={note ?? t('talent.makeup.hint')}
      />
      <CardBody className="flex flex-col gap-4">
        <p className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-2 w-4 rounded-sm bg-ink-muted/40" />
            {`${t('talent.makeup.pool')} (${data.pool})`}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block h-2 w-4 rounded-sm bg-action" />
            {`${t('talent.makeup.shortlist')} (${data.shortlist})`}
          </span>
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          {DIMENSIONS.map((dim) => (
            <MakeupTable key={dim} dim={dim} rows={data.makeup[dim] ?? []} label={label} />
          ))}
        </div>
      </CardBody>
    </Card>
  );
}

function MakeupTable({
  dim,
  rows,
  label,
}: {
  dim: MakeupDimension;
  rows: MakeupRow[];
  label: (dim: MakeupDimension, key: string) => string;
}) {
  const { t } = useTranslation();
  return (
    <table className="w-full text-sm" data-dimension={dim}>
      <caption className="pb-1 text-start text-sm font-semibold text-ink">
        {t(`talent.makeup.dimension.${dim}`)}
      </caption>
      <thead className="sr-only">
        <tr>
          <th>{t(`talent.makeup.dimension.${dim}`)}</th>
          <th>{t('talent.makeup.pool')}</th>
          <th>{t('talent.makeup.shortlist')}</th>
          <th>{t('talent.makeup.gap')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} data-key={r.key}>
            <th scope="row" className="w-28 py-1 pe-2 text-start text-xs font-normal text-ink">
              {label(dim, r.key)}
            </th>
            <td className="py-1">
              <span className="flex flex-col gap-0.5" aria-hidden>
                <span className="h-1.5 rounded-e-sm bg-ink-muted/40" style={{ width: `${r.poolShare}%` }} />
                <span className="h-1.5 rounded-e-sm bg-action" style={{ width: `${r.shortlistShare}%` }} />
              </span>
              <span className="sr-only">{`${fmt1(r.poolShare)}%`}</span>
            </td>
            <td className="w-24 py-1 ps-2 text-end text-xs text-ink-muted tabular">
              <span className="sr-only">{`${fmt1(r.shortlistShare)}%`}</span>
              <span aria-hidden>{`${fmt1(r.poolShare)}% → ${fmt1(r.shortlistShare)}%`}</span>
            </td>
            <td
              className={`w-14 py-1 ps-2 text-end text-xs tabular ${Math.abs(r.gap) >= 10 ? 'font-semibold text-ink' : 'text-ink-muted'}`}
            >
              {`${r.gap > 0 ? '+' : ''}${fmt1(r.gap)}`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Saves bytes from the API as a file. */
export function saveBytes(bytes: ArrayBuffer, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
