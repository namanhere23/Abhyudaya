import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { Dialog } from '../../components/ui/overlays';
import { Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';
import { entityPath } from '../entity-links';
import { Link } from 'react-router';

interface Hit {
  id: string;
  humanId: string;
  nameEn: string;
  nameHi: string | null;
}

/** Global search by name (either script) or permanent ID; results are scope-filtered by the API. */
export function GlobalSearch() {
  const { t, i18n } = useTranslation();
  const { client } = useSession();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const h = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(h);
  }, [q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const result = useQuery({
    queryKey: ['search', debounced],
    queryFn: ({ signal }) =>
      client.get<{ athletes: Hit[]; coaches: Hit[] }>('/search', { q: debounced }, { signal }),
    enabled: open && debounced.length >= 2,
    staleTime: 30_000,
  });

  const name = (h: Hit) => (i18n.language === 'hi' && h.nameHi ? h.nameHi : h.nameEn);
  const groups: { key: 'athletes' | 'coaches'; label: string }[] = [
    { key: 'athletes', label: t('nav.athletes') },
    { key: 'coaches', label: t('nav.coaches') },
  ];
  const total = (result.data?.athletes.length ?? 0) + (result.data?.coaches.length ?? 0);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-10 w-full max-w-md items-center gap-2 rounded-[var(--radius-input)] border border-line bg-sunken px-3 text-start text-sm text-ink-subtle hover:border-line-strong"
      >
        <Search aria-hidden className="size-4 shrink-0" />
        <span className="hidden truncate sm:inline">{t('shell.searchPlaceholder')}</span>
        <span className="sm:hidden">{t('shell.searchShort')}</span>
        <kbd className="ms-auto hidden rounded border border-line bg-surface px-1.5 text-xs text-ink-muted lg:inline">
          Ctrl K
        </kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen} title={t('common.search')} size="lg">
        <input
          autoFocus
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label={t('shell.searchPlaceholder')}
          placeholder={t('shell.searchPlaceholder')}
          className="h-12 w-full rounded-[var(--radius-input)] border border-line-strong bg-surface px-4 text-base focus-visible:border-action"
        />
        <div className="mt-3 min-h-24" aria-live="polite">
          {debounced.length < 2 ? (
            <p className="text-sm text-ink-muted">{t('shell.searchHint')}</p>
          ) : result.isPending ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-9" />
              <Skeleton className="h-9" />
            </div>
          ) : total === 0 ? (
            <p className="text-sm text-ink-muted">{t('shell.searchNoMatch', { q: debounced })}</p>
          ) : (
            groups.map((g) =>
              result.data?.[g.key].length ? (
                <section key={g.key} className="mb-3">
                  <h3 className="mb-1 text-xs font-semibold text-ink-muted">{g.label}</h3>
                  <ul>
                    {result.data[g.key].map((h) => {
                      const to = entityPath(g.key === 'athletes' ? 'athlete' : 'coach', h.id);
                      const body = (
                        <>
                          <span className="font-medium text-ink">{name(h)}</span>
                          <span className="text-xs text-ink-muted tabular">{h.humanId}</span>
                        </>
                      );
                      return (
                        <li key={h.id}>
                          {to ? (
                            <Link
                              to={to}
                              onClick={() => setOpen(false)}
                              className="flex h-10 items-center justify-between gap-3 rounded-[var(--radius-input)] px-2 hover:bg-action-soft"
                            >
                              {body}
                            </Link>
                          ) : (
                            <div className="flex h-10 items-center justify-between gap-3 px-2">{body}</div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null,
            )
          )}
        </div>
      </Dialog>
    </>
  );
}
