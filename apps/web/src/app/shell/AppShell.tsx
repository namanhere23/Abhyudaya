import { Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { navFor } from '../routes';
import { primaryNavigation, withNotifications } from './navigation-presentation';
import { usePreferences } from '../../lib/preferences';
import { useSession } from '../../lib/session';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { TopBar } from './TopBar';
import { DemoWatermark, OfflineBanner, UpdatePrompt } from './StatusBanners';
import { ReauthDialog } from '../auth/ReauthDialog';
import { WorkspaceDateline } from './WorkspaceDateline';

export function AppShell() {
  const { t } = useTranslation();
  const { me, can } = useSession();
  const location = useLocation();
  const prefs = usePreferences();
  const demo = Boolean(me?.demo);
  const items = withNotifications(navFor(can, demo));
  const primaryPaths = primaryNavigation(me?.position.role, items);

  return (
    <div className="console-shell flex min-h-dvh bg-page">
      <a
        href="#main"
        className="sr-only z-50 rounded bg-action px-3 py-2 text-action-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t('shell.skipToContent')}
      </a>
      <Sidebar
        items={items}
        collapsed={prefs.navCollapsed}
        onToggle={() => prefs.setNavCollapsed(!prefs.navCollapsed)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        {demo && <DemoWatermark />}
        <UpdatePrompt />
        <TopBar
          theme={prefs.theme}
          onTheme={prefs.setTheme}
          presenter={prefs.presenter}
          onPresenter={prefs.setPresenter}
        />
        <OfflineBanner />
        <main
          id="main"
          tabIndex={-1}
          className="relative z-10 mx-auto w-full max-w-[1280px] flex-1 px-4 pt-4 pb-[calc(6rem+env(safe-area-inset-bottom))] focus:outline-none sm:px-6 sm:pt-6 md:pb-10 xl:px-10 xl:pt-7"
        >
          <div key={location.pathname} className="page-enter">
            <WorkspaceDateline pathname={location.pathname} items={items} />
            <Outlet />
          </div>
        </main>
      </div>
      <BottomNav items={items} primaryPaths={primaryPaths} />
      <ReauthDialog />
    </div>
  );
}
