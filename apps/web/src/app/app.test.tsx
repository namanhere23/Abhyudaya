import { beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18n, storedLanguage } from '../lib/i18n';
import { fakeApi, meFor } from '../test/fake-api';
import { renderApp } from '../test/render';

const health = {
  'GET /health': () => ({ status: 200, body: { status: 'ok', version: 'test', demo: false } }),
};

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

describe('route guard', () => {
  it('sends anonymous users to sign-in and back to where they were heading after OTP sign-in', async () => {
    const user = userEvent.setup();
    const me = meFor('directorate', { 'config.manage': 'state' });
    const api = fakeApi({
      ...health,
      'POST /auth/otp/request': () => ({ status: 202, body: { sent: true, expiresIn: 300 } }),
      'POST /auth/otp/verify': () => ({
        status: 200,
        body: {
          accessToken: 'a',
          refreshToken: 'refresh-token-0123456789',
          expiresIn: 900,
          deviceId: null,
          user: me.user,
          position: me.position,
          positions: me.positions,
        },
      }),
      'GET /me': () => ({ status: 200, body: me }),
      'GET /admin/config': () => ({ status: 200, body: [] }),
    });
    const { router } = renderApp(api.client, '/admin/settings');
    expect(await screen.findByRole('heading', { name: 'Sign in to Abhyudaya' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/sign-in');

    await user.type(screen.getByLabelText(/Mobile number/), '98765 43210');
    await user.click(screen.getByRole('button', { name: 'Send OTP' }));
    await user.type(await screen.findByLabelText('6-digit code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify and sign in' }));

    expect(await screen.findByRole('heading', { name: 'Thresholds and rules' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/admin/settings');
    expect(api.calls.find((c) => c.path === '/auth/otp/request')?.body).toEqual({ phone: '9876543210' });
  });

  it('sends an anonymous visitor at the root to the public landing page', async () => {
    const api = fakeApi({ ...health });
    const { router } = renderApp(api.client, '/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Every rise, measured.' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/welcome');
  });

  it('rejects an invalid mobile number before calling the server', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ ...health });
    renderApp(api.client, '/sign-in');
    await user.type(await screen.findByLabelText(/Mobile number/), '12345');
    await user.click(screen.getByRole('button', { name: 'Send OTP' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(api.calls.some((c) => c.path === '/auth/otp/request')).toBe(false);
  });

  it('asks officials for the second-step code when required', async () => {
    const user = userEvent.setup();
    const me = meFor('district_officer', {});
    const api = fakeApi({
      ...health,
      'POST /auth/login': () => ({
        status: 200,
        body: { otpRequired: true, challengeId: '0190a000-0000-7000-8000-0000000000aa', expiresIn: 300 },
      }),
      'POST /auth/login/otp': () => ({
        status: 200,
        body: {
          accessToken: 'a',
          refreshToken: 'refresh-token-0123456789',
          expiresIn: 900,
          deviceId: null,
          user: me.user,
          position: me.position,
          positions: me.positions,
        },
      }),
      'GET /me': () => ({ status: 200, body: me }),
    });
    renderApp(api.client, '/sign-in');
    await user.click(await screen.findByRole('tab', { name: 'Official sign-in' }));
    await user.type(screen.getByLabelText('Official email or mobile'), 'dso.lucknow@example.in');
    await user.type(screen.getByLabelText('Password'), 'correct horse');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await user.type(await screen.findByLabelText('6-digit code'), '654321');
    await user.click(screen.getByRole('button', { name: 'Verify and sign in' }));
    expect(await screen.findByRole('heading', { name: /Namaste, Meera/ })).toBeInTheDocument();
  });
});

describe('idle sign-out (auth.web_idle_minutes)', () => {
  it('tells the user why they were signed out, once', async () => {
    sessionStorage.setItem('kp.idleSignedOut', '30');
    const api = fakeApi({ ...health });
    renderApp(api.client, '/sign-in');
    expect(await screen.findByRole('status')).toHaveTextContent(
      'You were signed out after 30 minutes without activity',
    );
    await waitFor(() => expect(sessionStorage.getItem('kp.idleSignedOut')).toBeNull());
  });
});

describe('navigation by capability', () => {
  it('hides links the position cannot open and blocks direct visits', async () => {
    const api = fakeApi(
      { ...health, 'GET /me': () => ({ status: 200, body: meFor('coach', { 'training.record': 'own' }) }) },
      { signedIn: true },
    );
    renderApp(api.client, '/admin/settings');
    expect(
      await screen.findByRole('heading', { name: 'This page is not part of your role' }),
    ).toBeInTheDocument();
    const nav = screen.getAllByRole('navigation', { name: 'Main navigation' })[0]!;
    expect(within(nav).getByRole('link', { name: 'Home' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Thresholds and rules' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Design system' })).toBeNull();
  });

  it('shows admin links to a position holding config.manage, and demo pages only in demo mode', async () => {
    const api = fakeApi(
      {
        ...health,
        'GET /me': () => ({ status: 200, body: meFor('mis_admin', { 'config.manage': 'state' }, true) }),
      },
      { signedIn: true },
    );
    renderApp(api.client, '/');
    const nav = (await screen.findAllByRole('navigation', { name: 'Main navigation' }))[0]!;
    expect(within(nav).getByRole('link', { name: 'Thresholds and rules' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Design system' })).toBeInTheDocument();
    expect(screen.getByText('Demo — synthetic data')).toBeInTheDocument();
  });
});

describe('language', () => {
  it('starts in the account language when this browser has no saved choice', async () => {
    localStorage.removeItem('kp.lang');
    const me = meFor('coach', { 'training.record': 'own' });
    me.user.preferredLang = 'hi';
    const api = fakeApi({ ...health, 'GET /me': () => ({ status: 200, body: me }) }, { signedIn: true });
    renderApp(api.client, '/');
    expect(await screen.findByRole('heading', { name: 'नमस्ते, मीरा' })).toBeInTheDocument();
    expect(localStorage.getItem('kp.lang')).toBeNull();
  });

  it('switches the interface to Hindi and remembers the choice', async () => {
    const user = userEvent.setup();
    const api = fakeApi(
      { ...health, 'GET /me': () => ({ status: 200, body: meFor('coach', { 'training.record': 'own' }) }) },
      { signedIn: true },
    );
    renderApp(api.client, '/');
    expect(await screen.findByRole('heading', { name: 'Namaste, Meera' })).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'हि' })[0]!);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'नमस्ते, मीरा' })).toBeInTheDocument());
    expect(document.documentElement.lang).toBe('hi');
    expect(storedLanguage()).toBe('hi');
    expect(
      within(screen.getAllByRole('navigation')[0]!).getByRole('link', { name: 'होम' }),
    ).toBeInTheDocument();
  });
});
