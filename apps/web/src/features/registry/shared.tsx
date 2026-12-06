import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, type ConsentStatus, type RegistryLookups } from '@khel/api-client';
import { Badge } from '../../components/ui/StatusChip';
import { useSession } from '../../lib/session';

/** Reference lists for registry forms; they change rarely, so one fetch serves the session. */
export function useLookups() {
  const { client } = useSession();
  return useQuery<RegistryLookups>({
    queryKey: ['registry', 'lookups'],
    queryFn: () => client.registry.lookups(),
    staleTime: 30 * 60_000,
  });
}

/** The current UI language. */
export function useLang(): 'en' | 'hi' {
  const { i18n } = useTranslation();
  return i18n.language === 'hi' ? 'hi' : 'en';
}

/** A bilingual name in the reader's language, falling back to English. */
export const pick = (
  lang: 'en' | 'hi',
  en: string | null | undefined,
  hi: string | null | undefined,
): string => (lang === 'hi' && hi ? hi : en) ?? '';

const CONSENT_TONE: Record<ConsentStatus, 'action' | 'insight' | 'neutral'> = {
  full: 'action',
  core: 'insight',
  none: 'neutral',
  withdrawn: 'neutral',
};

/** Consent in force; the label carries the meaning, the tone only groups it. */
export function ConsentBadge({ status }: { status: ConsentStatus }) {
  const { t } = useTranslation();
  return (
    <Badge tone={CONSENT_TONE[status]} className={status === 'withdrawn' ? 'text-danger' : undefined}>
      {t(`registry.consent.status.${status}`)}
    </Badge>
  );
}

/** Field errors from a 400/422 problem, keyed by the request path the server reported. */
export function problemFields(err: unknown): Record<string, string> {
  if (!(err instanceof ApiError)) return {};
  const out: Record<string, string> = {};
  for (const [path, message] of Object.entries(err.fieldErrors)) out[path.replace(/^body\./, '')] = message;
  return out;
}

/** A refused write's rule code (e.g. `possible_duplicate`), if any. */
export const ruleCode = (err: unknown): string | undefined =>
  err instanceof ApiError ? err.problem?.code : undefined;

/** Reads a browser File as base64 for the JSON upload endpoints. */
export async function fileToBase64(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Saves bytes as a file (templates, ID cards). */
export function saveBytes(bytes: ArrayBuffer | string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const todayIso = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

export function PageHeader({
  title,
  intro,
  actions,
}: {
  title: string;
  intro?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {intro && <p className="mt-1 max-w-[70ch] text-ink-muted">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}
