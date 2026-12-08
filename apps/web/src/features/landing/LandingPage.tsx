import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { cn } from '../../lib/cn';
import { useSession } from '../../lib/session';
import { BrandLockup } from '../../components/brand/BrandMark';
import { CalendarDate } from '../../components/layout/CalendarDate';
import { LanguageToggle } from '../../app/shell/TopBar';
import { detectTier, TIER_SETTINGS, type MotionTier } from './capability';
import { StaticPoster } from './StaticPoster';
import { DistrictPoster } from './DistrictPoster';
import { LandingSections } from './LandingSections';
import './landing.css';

const RiseScene = lazy(() => import('./RiseScene'));

/** Chapters of the story, one per particle formation (formations.ts). Chapter 0 is the hero. */
export const CHAPTERS = ['track', 'districts', 'rise', 'pathway', 'sun'] as const;

/**
 * Public landing page, "The Rise". A sticky WebGL layer tells the story in five formations while the
 * DOM text above it scrolls normally, so every word stays selectable, translatable and readable by
 * assistive technology. Devices that should not animate get a still poster and the same text.
 */
export function LandingPage() {
  const { t, i18n } = useTranslation();
  const { status } = useSession();
  const [tier] = useState<MotionTier>(detectTier);
  const [chapter, setChapter] = useState(0);
  const [storyVisible, setStoryVisible] = useState(true);
  const story = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const animate = tier !== 'static';
  const signedIn = status === 'ready';

  // The canvas only renders while the story is on screen; the header turns light once it has passed.
  useEffect(() => {
    const el = story.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setStoryVisible(Boolean(e?.isIntersecting)), {
      rootMargin: '0px 0px -85% 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Scroll timeline: drives the scene's progress, the sky's dawn and each chapter's text reveal.
  useLayoutEffect(() => {
    if (!animate || !story.current || !root.current) return;
    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        trigger: story.current,
        start: 'top top',
        end: 'bottom bottom',
        onUpdate: (s) => {
          progress.current = s.progress * (CHAPTERS.length - 1);
          story.current?.style.setProperty('--dawn', String(s.progress));
          setChapter(Math.round(s.progress * (CHAPTERS.length - 1)));
        },
      });
      gsap
        .timeline({ defaults: { ease: 'expo.out', duration: 1.4 } })
        .from('[data-hero-word]', { yPercent: 110, stagger: 0.07 })
        .from('[data-hero-fade]', { opacity: 0, y: 24, stagger: 0.1, duration: 1.1 }, '-=1.0');
      gsap.utils.toArray<HTMLElement>('[data-chapter]').forEach((panel) => {
        const items = panel.querySelectorAll('[data-reveal]');
        gsap
          .timeline({ scrollTrigger: { trigger: panel, start: 'top 75%', end: 'bottom 25%', scrub: 0.6 } })
          .fromTo(items, { opacity: 0, y: 48 }, { opacity: 1, y: 0, stagger: 0.08, ease: 'power2.out' })
          .to(items, { opacity: 1, duration: 1.2 })
          .to(items, { opacity: 0, y: -32, stagger: 0.05, ease: 'power2.in' });
      });
    }, root);
    return () => ctx.revert();
  }, [animate, i18n.language]);

  // The public page mounts after language loading, so the browser can miss its initial fragment.
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target || !root.current?.contains(target)) return;
    const frame = requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: 'instant' }));
    return () => cancelAnimationFrame(frame);
  }, []);

  const settings = tier === 'static' ? null : TIER_SETTINGS[tier];
  const cta = signedIn ? { to: '/', label: t('landing.nav.openConsole') } : { to: '/sign-in', label: t('landing.nav.signIn') };

  return (
    <div ref={root} className="landing min-h-dvh overflow-x-clip">
      <a
        href="#landing-main"
        className="sr-only z-50 rounded bg-white px-3 py-2 text-[var(--l-ink)] focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t('landing.skip')}
      </a>

      <header
        className={cn(
          'fixed inset-x-0 top-0 z-40 transition-colors duration-300',
          storyVisible
            ? 'bg-transparent'
            : 'border-b border-[var(--l-line)] bg-[var(--l-day)]/90 text-[var(--l-ink)] backdrop-blur-md',
        )}
      >
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-4 px-5 sm:px-8">
          <Link to="/welcome" className="rounded-[var(--radius-input)]">
            <BrandLockup inverse={storyVisible} className="[&>span:last-child>span:last-child]:max-sm:hidden" />
          </Link>
          <nav aria-label={t('shell.mainNav')} className="ms-6 hidden items-center gap-6 text-sm font-medium lg:flex">
            {(['platform', 'roles', 'meaning'] as const).map((id) => (
              <a
                key={id}
                href={`#${id}`}
                className={cn(
                  'transition-colors',
                  storyVisible ? 'text-[var(--l-moon-muted)] hover:text-white' : 'text-[var(--l-ink-muted)] hover:text-[var(--l-ink)]',
                )}
              >
                {t(`landing.nav.${id}`)}
              </a>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-3">
            <LanguageToggle value={i18n.language === 'hi' ? 'hi' : 'en'} inverse={storyVisible} />
            <Link
              to={cta.to}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold whitespace-nowrap transition-colors sm:px-4',
                storyVisible ? 'bg-white text-[var(--l-ink)] hover:bg-[var(--l-moon)]' : 'bg-action text-action-ink hover:bg-action-hover',
              )}
            >
              {cta.label}
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
      </header>

      <main id="landing-main" tabIndex={-1} className="focus:outline-none">
        <section ref={story} aria-labelledby="landing-title" className="relative">
          {/* Sticky stage: sky, particles and the chapter rail stay put while the chapters scroll over. */}
          <div className="landing-sky landing-grain sticky top-0 h-dvh overflow-hidden" aria-hidden>
            {settings ? (
              <Suspense fallback={null}>
                <RiseScene
                  count={settings.count}
                  dpr={settings.dpr}
                  progress={progress}
                  active={storyVisible}
                  eventSource={story}
                />
              </Suspense>
            ) : (
              <StaticPoster />
            )}
          </div>

          <ChapterRail active={chapter} visible={animate && storyVisible} />

          <div className="relative -mt-[100dvh]">
            <Hero signedIn={signedIn} />
            {CHAPTERS.slice(1).map((id, i) => (
              <article
                key={id}
                data-chapter
                id={`chapter-${id}`}
                aria-labelledby={`chapter-${id}-title`}
                className={cn(
                  'landing-scrim flex min-h-dvh items-end px-5 pb-24 sm:px-8 lg:items-center lg:pb-0',
                  !animate && id === 'districts' && 'landing-static-districts',
                )}
              >
                {!animate && id === 'districts' && <DistrictPoster />}
                <div className="mx-auto w-full max-w-[1440px]">
                  <div className="max-w-xl lg:ps-16">
                    <p data-reveal className="flex items-center gap-3 text-sm font-semibold text-[var(--l-saffron)]">
                      <span className="tabular text-[var(--l-moon-muted)]">{String(i + 2).padStart(2, '0')}</span>
                      <span aria-hidden className="h-px w-8 bg-[var(--l-saffron)]" />
                      {t(`landing.chapters.${id}.kicker`)}
                    </p>
                    <h2
                      id={`chapter-${id}-title`}
                      data-reveal
                      className="display mt-5 text-[clamp(2.4rem,5.2vw,4.6rem)] text-white"
                    >
                      {t(`landing.chapters.${id}.title`)}
                    </h2>
                    <p data-reveal className="mt-6 max-w-lg text-lg leading-relaxed text-[var(--l-moon)]">
                      {t(`landing.chapters.${id}.body`)}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <div aria-hidden className="landing-dawn h-[45vh]" />
        <LandingSections cta={cta} />
      </main>
    </div>
  );
}

function Hero({ signedIn }: { signedIn: boolean }) {
  const { t } = useTranslation();
  const words = t('landing.hero.title').split(' ');
  return (
    <div className="landing-scrim relative flex min-h-dvh flex-col justify-end px-5 pt-28 pb-16 sm:px-8 lg:justify-center lg:pb-0">
      <div className="mx-auto w-full max-w-[1440px]">
        <div className="max-w-3xl lg:ps-16">
          <p data-hero-fade className="flex items-center gap-3 text-sm font-semibold tracking-wide text-[var(--l-moon)]">
            <span aria-hidden className="tricolour-rule w-10 rounded-full" />
            {t('landing.hero.eyebrow')}
          </p>
          <div data-hero-fade className="mt-2 [&_time]:text-[var(--l-moon-muted)]"><CalendarDate /></div>
          <h1 id="landing-title" aria-label={t('landing.hero.title')} className="display landing-hero-title mt-6 text-white">
            {words.map((w, i) => (
              <span key={i} aria-hidden>
                <span className="-mb-[0.14em] inline-block overflow-hidden pt-[0.04em] pb-[0.2em] align-bottom">
                  <span data-hero-word className="inline-block">
                    {w}
                  </span>
                </span>
                {i < words.length - 1 && ' '}
              </span>
            ))}
          </h1>
          <p data-hero-fade className="mt-7 max-w-xl text-lg leading-relaxed text-[var(--l-moon)] sm:text-xl">
            {t('landing.hero.lede')}
          </p>
          <div data-hero-fade className="mt-9 flex flex-wrap items-center gap-3">
            <Link
              to={signedIn ? '/' : '/sign-in'}
              className="group inline-flex h-12 items-center gap-2 rounded-full bg-[var(--l-saffron)] px-6 text-base font-semibold text-[var(--l-night)] transition-[background-color,transform] hover:bg-[var(--ab-saffron-400)] active:translate-y-px"
            >
              {signedIn ? t('landing.nav.openConsole') : t('landing.hero.primary')}
              <ArrowRight aria-hidden className="size-5 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <a
              href="#chapter-districts"
              className="inline-flex h-12 items-center gap-2 rounded-full border border-white/25 px-6 text-base font-semibold text-white transition-colors hover:border-white/60 hover:bg-white/5"
            >
              {t('landing.hero.secondary')}
            </a>
          </div>
        </div>
      </div>
      <div data-hero-fade className="absolute inset-x-0 bottom-6 hidden flex-col items-center gap-3 text-xs font-medium text-[var(--l-moon-muted)] lg:flex">
        {t('landing.hero.scroll')}
        <span aria-hidden className="landing-cue h-10 w-px bg-white/20" />
      </div>
    </div>
  );
}

function ChapterRail({ active, visible }: { active: number; visible: boolean }) {
  const { t } = useTranslation();
  return (
    <div
      aria-hidden
      title={t('landing.progressLabel')}
      className={cn(
        'pointer-events-none fixed top-1/2 left-6 z-30 hidden -translate-y-1/2 transition-opacity duration-500 xl:block',
        visible ? 'opacity-100' : 'opacity-0',
      )}
    >
      <ol className="flex flex-col gap-4">
        {CHAPTERS.map((id, i) => (
          <li
            key={id}
            className={cn(
              'flex items-center gap-3 text-xs font-semibold transition-colors duration-500',
              i === active ? 'text-white' : 'text-[var(--l-moon-muted)]/70',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'h-px transition-all duration-500',
                i === active ? 'w-8 bg-[var(--l-saffron)]' : 'w-4 bg-current',
              )}
            />
            <span className="tabular">{String(i + 1).padStart(2, '0')}</span>
            <span
              className={cn('hidden transition-opacity duration-500 2xl:inline', i === active ? 'opacity-100' : 'opacity-0')}
            >
              {t(`landing.chapterNames.${id}`)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
