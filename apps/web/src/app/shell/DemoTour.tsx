import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Drawer } from '../../components/ui/overlays';
import { Button } from '../../components/ui/Button';
import { useSession } from '../../lib/session';

/**
 * The demo walk-through (PRD §13.8, P20-T07): the stories in the order a presenter tells them. Each step
 * names whose eyes it is seen through and where it starts; the words live in i18n (`demoTour.steps.*`).
 * This is presentation, not a business rule: it only exists in demo mode.
 */
export const TOUR_STEPS = [
  { key: 'session', role: 'coach', path: '/today' },
  { key: 'testDay', role: 'institution_head', path: '/assessments' },
  { key: 'profile', role: 'coach', path: '/athletes' },
  { key: 'case', role: 'district_officer', path: '/alerts' },
  { key: 'district', role: 'district_officer', path: '/dashboard' },
  { key: 'achievements', role: 'athlete', path: '/achievements' },
  { key: 'family', role: 'guardian', path: '/portal' },
  { key: 'weights', role: 'mis_admin', path: '/admin/master-data' },
] as const;

export function DemoTour({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation();
  const { me, client, signedIn } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string>();
  const [failed, setFailed] = useState(false);
  const personas = useQuery({
    queryKey: ['demo-personas'],
    queryFn: () => client.auth.demoPersonas(),
    staleTime: 300_000,
    enabled: open,
  });

  const go = async (step: (typeof TOUR_STEPS)[number]) => {
    setBusy(step.key);
    setFailed(false);
    try {
      if (me?.position.role !== step.role) {
        // The first seeded person in the role: the one the demo script follows.
        const persona = (personas.data ?? (await client.auth.demoPersonas())).find(
          (p) => p.role === step.role,
        );
        if (!persona) throw new Error(`no demo persona for ${step.role}`);
        await client.auth.demoLogin(persona.positionId);
        await signedIn();
      }
      onOpenChange(false);
      void navigate(step.path);
    } catch {
      setFailed(true);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange} title={t('demoTour.title')}>
      <div className="flex flex-col gap-4 px-5 py-4">
        <p className="text-sm text-ink-muted">{t('demoTour.intro')}</p>
        {failed && (
          <p role="alert" className="text-sm text-danger">
            {t('errors.cantReach')}
          </p>
        )}
        <ol className="flex flex-col gap-3">
          {TOUR_STEPS.map((s, i) => {
            const current = me?.position.role === s.role;
            return (
              <li key={s.key} className="rounded-[var(--radius-card)] border border-line bg-surface p-3">
                <h3 className="font-semibold">
                  {i + 1}. {t(`demoTour.steps.${s.key}.title`)}
                </h3>
                <p className="text-xs text-ink-muted">{t('demoTour.as', { role: t(`roles.${s.role}`) })}</p>
                <p className="mt-1 text-sm">{t(`demoTour.steps.${s.key}.show`)}</p>
                <Button
                  className="mt-2"
                  size="sm"
                  variant={current ? 'primary' : 'secondary'}
                  disabled={busy !== undefined}
                  loading={busy === s.key}
                  onClick={() => void go(s)}
                  aria-label={`${t('demoTour.go')}: ${t(`demoTour.steps.${s.key}.title`)}`}
                >
                  {t('demoTour.go')}
                </Button>
              </li>
            );
          })}
        </ol>
        <p className="text-xs text-ink-muted">{t('demoTour.reset')}</p>
      </div>
    </Drawer>
  );
}
