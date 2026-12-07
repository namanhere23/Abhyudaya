import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Field, Input, Select } from '../../components/ui/fields';
import { useSession } from '../../lib/session';
import { pick, useLang, useLookups } from '../registry/shared';

export type SubjectLevel = 'state' | 'district' | 'institution' | 'athlete' | 'coach';

/** Picks what a report is about: a district from the lookups, or a searched institution, athlete or coach. */
export function SubjectPicker({
  level,
  value,
  onChange,
}: {
  level: SubjectLevel;
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const lang = useLang();
  const { client } = useSession();
  const lookups = useLookups();
  const [q, setQ] = useState('');
  const search = useQuery({
    queryKey: ['reports', 'subjects', level, q],
    queryFn: async (): Promise<{ id: string; label: string }[]> => {
      if (level === 'institution')
        return (await client.registry.institutions.list({ q: q || undefined, limit: 25 })).items.map((i) => ({
          id: i.id,
          label: `${pick(lang, i.name, i.nameHi)} (${i.humanId})`,
        }));
      if (level === 'athlete')
        return (await client.registry.athletes.list({ q: q || undefined, limit: 25 })).items.map((a) => ({
          id: a.id,
          label: `${pick(lang, a.nameEn, a.nameHi)} (${a.humanId})`,
        }));
      return (await client.registry.coaches.list({ q: q || undefined, limit: 25 })).items.map((c) => ({
        id: c.id,
        label: `${pick(lang, c.nameEn, c.nameHi)} (${c.humanId})`,
      }));
    },
    enabled: level === 'institution' || level === 'athlete' || level === 'coach',
    placeholderData: keepPreviousData,
  });
  if (level === 'state') return null;
  const label = t(`reportCentre.subject.${level}`);
  if (level === 'district')
    return (
      <Field label={label} required>
        {({ id }) => (
          <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="">{t('reportCentre.subject.choose')}</option>
            {(lookups.data?.districts ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {pick(lang, d.name, d.nameHi)}
              </option>
            ))}
          </Select>
        )}
      </Field>
    );
  const options = search.data ?? [];
  return (
    <div className="flex flex-col gap-2">
      <Field label={t('reportCentre.subject.search')}>
        {({ id }) => <Input id={id} type="search" value={q} onChange={(e) => setQ(e.target.value)} />}
      </Field>
      <Field label={label} required>
        {({ id }) => (
          <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="">{t('reportCentre.subject.choose')}</option>
            {value && !options.some((o) => o.id === value) && <option value={value}>{value}</option>}
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </div>
  );
}
