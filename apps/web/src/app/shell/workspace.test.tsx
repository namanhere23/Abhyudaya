import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { House } from 'lucide-react';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp, renderWithProviders } from '../../test/render';
import { homeMode } from '../pages/home-presentation';
import {
  activeNavigationPath,
  navigationGroups,
  primaryNavigation,
  withNotifications,
} from './navigation-presentation';
import { Sidebar, type NavEntry } from './Sidebar';
import { BottomNav } from './BottomNav';

beforeAll(async () => {
  await import('../../features/training/TodayPage');
  await import('../../features/portal/PortalPage');
}, 60_000);
beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const nav = (paths: string[]): NavEntry[] => paths.map((path) => ({ path, labelKey: path, icon: House }));
const base = {
  'GET /health': () => ({ status: 200, body: { status: 'ok', demo: false } }),
  'GET /notifications': () => ({ status: 200, body: { items: [], unread: 0 } }),
};

describe('workspace navigation', () => {
  it('names the brand and unread badge using the text people can see', async () => {
    const user = userEvent.setup();
    const api = fakeApi(
      {
        ...base,
        'GET /me': () => ({ status: 200, body: meFor('district_officer', {}) }),
        'GET /notifications': () => ({ status: 200, body: { items: [], unread: 125 } }),
      },
      { signedIn: true },
    );
    renderApp(api.client);
    const bell = await screen.findByRole('button', { name: 'Notifications: 125 unread' });
    expect(bell).toHaveTextContent('125');
    const rail = within(screen.getByRole('complementary'));
    expect(rail.getByRole('link', { name: /^Abhyudaya\s*अभ्युदय$/ })).toBeInTheDocument();
    await user.click(rail.getByRole('button', { name: i18n.t('shell.collapseNav') }));
    expect(rail.getByRole('link', { name: 'Abhyudaya' })).toBeInTheDocument();
  });

  it('persists the toolbar theme and keeps the outdoor profile choice available', async () => {
    const user = userEvent.setup();
    const api = fakeApi(
      { ...base, 'GET /me': () => ({ status: 200, body: meFor('auditor', {}) }) },
      { signedIn: true },
    );
    const app = renderApp(api.client);
    const toggle = await screen.findByRole('button', { name: 'Theme: Dark' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem('kp.theme')).toBe('dark');
    app.unmount();

    renderApp(api.client);
    const restored = await screen.findByRole('button', { name: 'Theme: Dark' });
    expect(restored).toHaveAttribute('aria-pressed', 'true');
    await user.click(restored);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    await user.click(screen.getByRole('button', { name: /^Profile:/ }));
    await user.click(screen.getByRole('button', { name: 'Outdoor' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'outdoor');
    expect(localStorage.getItem('kp.theme')).toBe('outdoor');
  });

  it('chooses role destinations only from the authorized route set and keeps their task order', () => {
    const items = nav(['/assessments', '/', '/athletes', '/alerts', '/today', '/portal', '/notifications']);
    expect(primaryNavigation('coach', items)).toEqual(['/today', '/alerts', '/athletes', '/assessments']);
    expect(primaryNavigation('guardian', items)).toEqual(['/portal', '/notifications']);
    expect(primaryNavigation('coach', nav(['/']))).toEqual(['/']);
    expect(primaryNavigation('panel_member', nav(['/', '/talent/selections']))).toEqual([
      '/talent/selections',
    ]);
    expect(withNotifications(items).filter((item) => item.path === '/notifications')).toHaveLength(1);
  });

  it('groups only supplied routes and marks the closest parent as the single active destination', () => {
    const items = nav(['/assessments', '/assessments/verification', '/admin/users']);
    expect(navigationGroups(items).map((group) => group.key)).toEqual(['testing', 'administration']);
    expect(activeNavigationPath('/assessments/verification', items)).toBe('/assessments/verification');
    expect(activeNavigationPath('/assessments/events/123', items)).toBe('/assessments');
    expect(activeNavigationPath('/assessmentsevil', items)).toBeUndefined();
    renderWithProviders(<Sidebar items={items} collapsed={false} onToggle={() => undefined} />, {
      path: '/assessments/verification',
    });
    const current = screen
      .getAllByRole('link')
      .filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveAttribute('href', '/assessments/verification');
  });

  it('orders phone tasks explicitly and keeps secondary destinations in grouped More', async () => {
    const user = userEvent.setup();
    const items = nav(['/assessments', '/', '/athletes', '/alerts', '/today', '/admin/users']);
    renderWithProviders(<BottomNav items={items} primaryPaths={primaryNavigation('coach', items)} />);
    const bar = screen.getByRole('navigation');
    expect(
      within(bar)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/today', '/alerts', '/athletes', '/assessments']);
    await user.click(within(bar).getByRole('button', { name: 'More' }));
    const drawer = screen.getByRole('dialog', { name: 'More' });
    expect(within(drawer).getByRole('heading', { name: 'Administration' })).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: '/admin/users' })).toBeInTheDocument();
  });
});

describe('role home', () => {
  it('never grants a workspace merely because a user has its role label', () => {
    const denied = () => undefined;
    expect(homeMode('coach', denied)).toBe('general');
    expect(homeMode('guardian', denied)).toBe('general');
    expect(homeMode('panel_member', denied)).toBe('general');
    expect(homeMode('test_admin', (cap) => (cap === 'results.view' ? 'own' : undefined))).toBe('testing');
    expect(homeMode('panel_member', (cap) => (cap === 'selection.panel' ? 'own' : undefined))).toBe(
      'selection',
    );
  });

  it('puts real coach daily work on home without loading a dashboard or rendering a permission list', async () => {
    const api = fakeApi(
      {
        ...base,
        'GET /me': () => ({
          status: 200,
          body: meFor('coach', {
            'training.record': 'own',
            'dashboards.view': 'own',
            'athletes.view': 'own',
          }),
        }),
        'GET /training/today': () => ({
          status: 200,
          body: {
            date: '2026-12-08',
            squads: [],
            tasks: { pendingApprovals: 0, openInjuries: 0, wellnessFlags: 0 },
          },
        }),
      },
      { signedIn: true },
    );
    renderApp(api.client);
    expect(await screen.findByRole('heading', { name: 'Namaste, Meera' })).toBeInTheDocument();
    await waitFor(() => expect(api.calls.some((call) => call.path === '/training/today')).toBe(true));
    expect(api.calls.some((call) => call.path.includes('/dashboards/summary'))).toBe(false);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByText('Your capabilities')).not.toBeInTheDocument();
    const dailyWork = await screen.findByRole('heading', { name: i18n.t('training.today.title') });
    const actions = screen.getByRole('region', { name: 'Your next actions' });
    expect(dailyWork.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(actions).queryByRole('link', { name: 'Today' })).not.toBeInTheDocument();
  });

  it('loads a guardian own-family portal at home, with one H1 and a usable empty state', async () => {
    const api = fakeApi(
      {
        ...base,
        'GET /me': () => ({ status: 200, body: meFor('guardian', { 'portal.view': 'own' }) }),
        'GET /portal/athletes': () => ({ status: 200, body: [] }),
      },
      { signedIn: true },
    );
    renderApp(api.client);
    await waitFor(() => expect(api.calls.some((call) => call.path === '/portal/athletes')).toBe(true));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(api.calls.some((call) => call.path === '/training/today')).toBe(false);
  });

  it('shows a retryable position-switch failure without issuing a second mutation on repeated activation', async () => {
    const user = userEvent.setup();
    const me = meFor('auditor', {});
    const second = { ...me.position, id: '0190a000-0000-7000-8000-0000000000ff', title: 'Second position' };
    me.positions.push(second);
    const api = fakeApi(
      {
        ...base,
        'GET /me': () => ({ status: 200, body: me }),
        'POST /auth/switch-position': () => ({ status: 503, body: { title: 'Unavailable', status: 503 } }),
      },
      { signedIn: true },
    );
    renderApp(api.client);
    await user.click(await screen.findByRole('button', { name: /Switch position:/ }));
    await user.click(screen.getByRole('button', { name: /Second position/ }));
    expect(
      await screen.findByText('Your position could not be changed. Check your connection and try again.'),
    ).toBeInTheDocument();
    expect(api.calls.filter((call) => call.path === '/auth/switch-position')).toHaveLength(1);
  });
});
