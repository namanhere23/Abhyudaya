import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  ArrowRight,
  ArrowUp,
  Building2,
  ClipboardCheck,
  Landmark,
  Languages,
  MapPinned,
  ScanEye,
  ShieldCheck,
  UserRound,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { BrandLockup } from '../../components/brand/BrandMark';

/** Section order and icons are page composition; all wording lives in i18n (`landing.*`). */
const MODULES = ['registry', 'training', 'assessment', 'video', 'analytics', 'alerts', 'talent', 'reports'] as const;
const ROLES: { id: string; icon: LucideIcon }[] = [
  { id: 'coach', icon: ClipboardCheck },
  { id: 'athlete', icon: UserRound },
  { id: 'institution', icon: Building2 },
  { id: 'district', icon: MapPinned },
  { id: 'directorate', icon: Landmark },
];
const PRINCIPLES: { id: string; icon: LucideIcon }[] = [
  { id: 'offline', icon: WifiOff },
  { id: 'bilingual', icon: Languages },
  { id: 'explainable', icon: ScanEye },
  { id: 'trust', icon: ShieldCheck },
];

function SectionHead({ id, kicker, title, lede }: { id: string; kicker: string; title: string; lede?: string }) {
  return (
    <div className="max-w-3xl">
      <p className="flex items-center gap-3 text-sm font-semibold text-[var(--l-saffron-ink)]">
        <span aria-hidden className="h-px w-8 bg-[var(--l-saffron)]" />
        {kicker}
      </p>
      <h2 id={id} className="display mt-5 text-[clamp(2.2rem,4.6vw,4rem)] text-[var(--l-ink)]">
        {title}
      </h2>
      {lede && <p className="mt-5 max-w-xl text-lg leading-relaxed text-[var(--l-ink-muted)]">{lede}</p>}
    </div>
  );
}

export function LandingSections({ cta }: { cta: { to: string; label: string } }) {
  const { t } = useTranslation();
  return (
    <>
      {/* Platform: a numbered ledger with hairlines, not a wall of cards. */}
      <section id="platform" aria-labelledby="platform-title" className="scroll-mt-20 bg-[var(--l-day)] text-[var(--l-ink)]">
        <div className="mx-auto max-w-[1440px] px-5 pt-8 pb-24 sm:px-8 lg:px-24 lg:pb-32">
          <SectionHead
            id="platform-title"
            kicker={t('landing.platform.kicker')}
            title={t('landing.platform.title')}
            lede={t('landing.platform.lede')}
          />
          <ol className="mt-16 grid gap-x-16 md:grid-cols-2">
            {MODULES.map((id, i) => (
              <li
                key={id}
                className="landing-row grid grid-cols-[3rem_1fr] gap-x-4 border-t border-[var(--l-line)] py-7"
              >
                <span className="landing-row-index tabular pt-0.5 text-sm font-semibold text-[var(--l-ink-subtle)] transition-colors">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div>
                  <h3 className="text-xl font-semibold tracking-tight">{t(`landing.platform.items.${id}.title`)}</h3>
                  <p className="mt-2 leading-relaxed text-[var(--l-ink-muted)]">{t(`landing.platform.items.${id}.body`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Roles: a relay. One lane line runs across, each role a handover point on it. */}
      <section id="roles" aria-labelledby="roles-title" className="scroll-mt-20 border-y border-[var(--l-line)] bg-[var(--l-paper)] text-[var(--l-ink)]">
        <div className="mx-auto max-w-[1440px] px-5 py-24 sm:px-8 lg:px-24 lg:py-32">
          <SectionHead id="roles-title" kicker={t('landing.roles.kicker')} title={t('landing.roles.title')} />
          <ol className="relative mt-16 grid gap-10 sm:grid-cols-2 lg:grid-cols-5 lg:gap-8">
            <span
              aria-hidden
              className="absolute top-5 right-0 left-0 hidden h-px bg-gradient-to-r from-[var(--l-saffron)] via-[var(--l-line)] to-[var(--l-green)] lg:block"
            />
            {ROLES.map(({ id, icon: Icon }) => (
              <li key={id} className="relative">
                <span className="relative flex size-10 items-center justify-center rounded-full border border-[var(--l-line)] bg-[var(--l-paper)] text-[var(--l-ink)]">
                  <Icon aria-hidden className="size-[18px]" strokeWidth={1.75} />
                </span>
                <h3 className="mt-5 text-lg font-semibold tracking-tight">{t(`landing.roles.items.${id}.title`)}</h3>
                <p className="mt-2 leading-relaxed text-[var(--l-ink-muted)]">{t(`landing.roles.items.${id}.body`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* The name: the word itself, set large over a jaali lattice (the carved screens of Lucknow and Fatehpur Sikri). */}
      <section id="meaning" aria-labelledby="meaning-title" className="relative scroll-mt-20 overflow-hidden bg-[var(--l-day)] text-[var(--l-ink)]">
        <Jaali />
        <div className="relative mx-auto grid max-w-[1440px] items-end gap-10 px-5 py-24 sm:px-8 lg:px-24 lg:py-36 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div>
            <h2 id="meaning-title" className="text-sm font-semibold text-[var(--l-saffron-ink)]">
              {t('landing.meaning.label')}
            </h2>
            <p lang="hi" className="landing-word mt-4 text-[var(--l-ink)]">
              {t('landing.meaning.word')}
            </p>
          </div>
          <dl className="max-w-xl border-s-2 border-[var(--l-saffron)] ps-6 xl:mb-8">
            <dt className="text-2xl font-semibold tracking-tight">
              {t('landing.meaning.roman')}
              <span className="ms-3 text-sm font-medium text-[var(--l-ink-subtle)]">{t('landing.meaning.pos')}</span>
            </dt>
            <dd className="mt-3 text-lg leading-relaxed text-[var(--l-ink-muted)]">{t('landing.meaning.definition')}</dd>
          </dl>
        </div>
      </section>

      {/* Dusk: principles, the call to action and the footer close the page at night again. */}
      <section aria-labelledby="principles-title" className="landing-sky landing-grain relative overflow-hidden text-[var(--l-moon)]">
        <div className="relative mx-auto max-w-[1440px] px-5 pt-24 pb-12 sm:px-8 lg:px-24 lg:pt-32">
          <p className="flex items-center gap-3 text-sm font-semibold text-[var(--l-saffron)]">
            <span aria-hidden className="h-px w-8 bg-[var(--l-saffron)]" />
            {t('landing.principles.kicker')}
          </p>
          <h2 id="principles-title" className="display mt-5 max-w-3xl text-[clamp(2.2rem,4.6vw,4rem)] text-white">
            {t('landing.principles.title')}
          </h2>
          <ul className="mt-14 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {PRINCIPLES.map(({ id, icon: Icon }) => (
              <li key={id} className="border-t border-white/15 pt-6">
                <Icon aria-hidden className="size-5 text-[var(--l-saffron)]" strokeWidth={1.75} />
                <h3 className="mt-4 text-lg font-semibold text-white">{t(`landing.principles.items.${id}.title`)}</h3>
                <p className="mt-2 leading-relaxed">{t(`landing.principles.items.${id}.body`)}</p>
              </li>
            ))}
          </ul>

          <div className="mt-28 flex flex-col items-start justify-between gap-8 border-t border-white/15 pt-14 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <h2 className="display text-[clamp(2.6rem,6vw,5.5rem)] text-white">{t('landing.cta.title')}</h2>
              <p className="mt-5 max-w-xl text-lg leading-relaxed">{t('landing.cta.body')}</p>
            </div>
            <Link
              to={cta.to}
              className="group inline-flex h-14 shrink-0 items-center gap-2 rounded-full bg-[var(--l-saffron)] px-8 text-lg font-semibold text-[var(--l-night)] transition-colors hover:bg-[var(--ab-saffron-400)]"
            >
              {cta.label}
              <ArrowRight aria-hidden className="size-5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>

        <footer className="relative border-t border-white/10">
          <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-5 py-10 text-sm sm:px-8 md:flex-row md:items-center md:justify-between lg:px-24">
            <BrandLockup inverse />
            <div className="text-[var(--l-moon-muted)]">
              <p className="font-medium text-[var(--l-moon)]">{t('landing.footer.dept')}</p>
              <p className="mt-1">{t('landing.footer.note')}</p>
            </div>
            <a href="#landing-main" className="inline-flex items-center gap-2 font-medium text-[var(--l-moon)] hover:text-white">
              <ArrowUp aria-hidden className="size-4" />
              {t('landing.footer.top')}
            </a>
          </div>
          <div aria-hidden className="tricolour-rule" />
        </footer>
      </section>
    </>
  );
}

/** Eight-pointed star lattice, the commonest jaali motif, drawn as a faint repeating pattern. */
function Jaali() {
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-0 size-full text-[var(--l-ink)] opacity-[0.07] [mask-image:radial-gradient(ellipse_70%_80%_at_30%_50%,black,transparent)]"
    >
      <defs>
        <pattern id="jaali" width="56" height="56" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1.2">
            <rect x="14" y="14" width="28" height="28" />
            <rect x="14" y="14" width="28" height="28" transform="rotate(45 28 28)" />
            <circle cx="28" cy="28" r="6" />
            <path d="M0 0L14 14M56 0L42 14M0 56L14 42M56 56L42 42" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#jaali)" />
    </svg>
  );
}
