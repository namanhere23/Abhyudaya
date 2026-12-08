import { useSearchParams } from 'react-router';

export interface UrlField<T extends string = string> {
  defaultValue: T;
  parse: (raw: string) => T | undefined;
}
type Fields = Record<string, UrlField>;
type Values<S extends Fields> = { [K in keyof S]: S[K]['defaultValue'] };

export function enumParam<T extends string>(allowed: readonly T[], defaultValue: T): UrlField<T> {
  return { defaultValue, parse: (raw) => allowed.find((value) => value === raw) };
}

/** Use only for non-sensitive navigation context, never names, notes, phone numbers or evidence. */
export function textParam(pattern: RegExp, maxLength = 80): UrlField {
  return {
    defaultValue: '',
    parse: (raw) => (raw.length <= maxLength && pattern.test(raw) ? raw : undefined),
  };
}

export const dateParam: UrlField = {
  defaultValue: '',
  parse: (raw) => {
    if (!raw) return '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
    const date = new Date(`${raw}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === raw ? raw : undefined;
  },
};

/** Validated URL state. User changes push history; pagination resets without losing other context. */
export function useUrlState<S extends Fields>(fields: S) {
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries(
    Object.entries(fields).map(([key, field]) => {
      const raw = params.get(key);
      return [key, raw === null ? field.defaultValue : (field.parse(raw) ?? field.defaultValue)];
    }),
  ) as Values<S>;
  const setValues = (changes: Partial<Values<S>>, options?: { replace?: boolean; resetPage?: boolean }) => {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, raw] of Object.entries(changes)) {
          const field = fields[key];
          if (!field || raw === undefined) continue;
          const value = field.parse(raw) ?? field.defaultValue;
          if (value === field.defaultValue) next.delete(key);
          else next.set(key, value);
        }
        if (options?.resetPage !== false) {
          next.delete('page');
          next.delete('cursor');
        }
        return next;
      },
      { replace: options?.replace ?? false },
    );
  };
  return { values, setValues, search: params.toString() ? `?${params}` : '' };
}

export function useUrlTab(allowed: readonly string[], fallback = allowed[0] ?? '') {
  const { values, setValues } = useUrlState({ tab: enumParam(allowed, fallback) });
  return { value: values.tab, onValueChange: (tab: string) => setValues({ tab }, { resetPage: false }) };
}
