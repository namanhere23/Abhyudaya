import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { DemoPersona } from '@khel/api-client';
import { ROLES } from '@khel/core';
import { Dialog } from '../../components/ui/overlays';
import { Avatar } from '../../components/ui/misc';
import { Skeleton } from '../../components/ui/states';
import { useSession } from '../../lib/session';

/** Roles a demo walk-through usually starts with (PRD §13.8); the rest follow in their usual order. */
const LEAD_ROLES = ['coach', 'institution_head', 'district_officer', 'directorate', 'athlete', 'guardian'];
const roleRank = (r: string) => {
  const i = LEAD_ROLES.indexOf(r);
  return i >= 0 ? i : LEAD_ROLES.length + (ROLES as readonly string[]).indexOf(r);
};

/** Demo-only: sign in as any seeded persona. Shows one person per role, with the full list on request. */
export function PersonaList({ onChosen }: { onChosen?: () => void }) {
  const { t, i18n } = useTranslation();
  const { client, changeIdentity } = useSession();
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [chooseError, setChooseError] = useState(false);
  const personas = useQuery({
    queryKey: ['demo-personas'],
    queryFn: () => client.auth.demoPersonas(),
    staleTime: 300_000,
  });
  const hi = i18n.language === 'hi';

  const shown = useMemo(() => {
    const list = [...(personas.data ?? [])].sort((a, b) => roleRank(a.role) - roleRank(b.role));
    if (!all) return list.filter((p, i) => list.findIndex((q) => q.role === p.role) === i);
    const f = filter.trim().toLowerCase();
    return f
      ? list.filter((p) =>
          `${p.displayName} ${p.displayNameHi ?? ''} ${p.title} ${t(`roles.${p.role}`)}`
            .toLowerCase()
            .includes(f),
        )
      : list;
  }, [personas.data, all, filter, t]);

  const choose = async (p: DemoPersona) => {
    if (choosing) return;
    setChoosing(true);
    setChooseError(false);
    try {
      await changeIdentity(() => client.auth.demoLogin(p.positionId));
      onChosen?.();
    } catch {
      setChooseError(true);
    } finally {
      setChoosing(false);
    }
  };

  if (personas.isPending)
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
    );
  if (personas.isError) return <p className="text-sm text-danger">{t('errors.cantReach')}</p>;
  if (personas.data.length === 0) return <p className="text-sm text-ink-muted">{t('authx.noPersonas')}</p>;

  return (
    <div className="flex flex-col gap-3">
      {chooseError && (
        <p role="alert" className="text-sm text-danger">
          {t('errors.cantReach')}
        </p>
      )}
      {choosing && (
        <p role="status" className="text-sm text-ink-muted">
          {t('common.loading')}
        </p>
      )}
      {all && (
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label={t('authx.filterPersonas')}
          placeholder={t('authx.filterPersonas')}
          className="h-10 rounded-[var(--radius-input)] border border-line-strong bg-surface px-3 text-sm"
        />
      )}
      <ul className={`grid grid-cols-1 gap-2 sm:grid-cols-2 ${all ? 'max-h-96 overflow-y-auto pe-1' : ''}`}>
        {shown.map((p) => {
          const name = hi && p.displayNameHi ? p.displayNameHi : p.displayName;
          return (
            <li key={p.positionId}>
              <button
                type="button"
                onClick={() => void choose(p)}
                disabled={choosing}
                className="flex w-full items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface px-3 py-2.5 text-start hover:border-action hover:bg-action-soft"
              >
                <Avatar name={p.displayName} size={40} />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">{name}</span>
                  <span className="block truncate text-xs text-ink-muted">{t(`roles.${p.role}`)}</span>
                  <span className="block truncate text-xs text-ink-subtle">
                    {hi && p.titleHi ? p.titleHi : p.title}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => setAll((v) => !v)}
        className="self-start text-sm font-medium text-action hover:underline"
      >
        {all ? t('authx.showFewerPersonas') : t('authx.showAllPersonas', { count: personas.data.length })}
      </button>
    </div>
  );
}

export function PersonaDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('auth.switchPersona')}
      description={t('authx.personasIntro')}
      size="lg"
    >
      <PersonaList onChosen={() => onOpenChange(false)} />
    </Dialog>
  );
}
