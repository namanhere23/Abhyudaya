import { beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18n } from '../../lib/i18n';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderApp } from '../../test/render';
import { TOUR_STEPS } from './DemoTour';

beforeEach(async () => {
  await i18n.changeLanguage('en');
});

const GUARDIAN_POSITION = '0190a000-0000-7000-8000-0000000000aa';

function demoApi(demo: boolean) {
  const coach = meFor('coach', { 'athletes.view': 'own' }, demo);
  const guardian = meFor('guardian', { 'portal.view': 'own' }, demo);
  let me = coach;
  const api = fakeApi(
    {
      'GET /health': () => ({ status: 200, body: { status: 'ok', version: 'test', demo } }),
      'GET /me': () => ({ status: 200, body: me }),
      'GET /auth/demo/personas': () => ({
        status: 200,
        body: [
          {
            positionId: 'p-coach',
            title: 'Coach',
            titleHi: null,
            role: 'coach',
            displayName: 'A',
            displayNameHi: null,
          },
          {
            positionId: GUARDIAN_POSITION,
            title: 'Guardian',
            titleHi: null,
            role: 'guardian',
            displayName: 'B',
            displayNameHi: null,
          },
        ],
      }),
      'POST /auth/demo/login': () => {
        me = guardian;
        return {
          status: 200,
          body: {
            accessToken: 'a2',
            refreshToken: 'refresh-token-9876543210',
            expiresIn: 900,
            deviceId: null,
            user: guardian.user,
            position: guardian.position,
            positions: guardian.positions,
          },
        };
      },
    },
    { signedIn: true },
  );
  return api;
}

describe('demo tour (P20-T07)', () => {
  it('every step has its words in English and Hindi', () => {
    for (const lang of ['en', 'hi'])
      for (const s of TOUR_STEPS) {
        for (const part of ['title', 'show'])
          expect(
            i18n.exists(`demoTour.steps.${s.key}.${part}`, { lng: lang, fallbackLng: [] }),
            `${lang} ${s.key}`,
          ).toBe(true);
      }
  });

  it('signs in as the step’s persona and opens where the story starts', async () => {
    const user = userEvent.setup();
    const api = demoApi(true);
    const { router } = renderApp(api.client, '/');
    await user.click(await screen.findByRole('button', { name: /^Profile:/ }));
    await user.click(await screen.findByRole('button', { name: 'Demo tour' }));
    const tour = await screen.findByRole('dialog', { name: 'Demo tour' });
    expect(within(tour).getAllByRole('listitem')).toHaveLength(TOUR_STEPS.length);
    await user.click(within(tour).getByRole('button', { name: 'Go: The family portal in Hindi' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/portal'));
    expect(api.calls.find((c) => c.path === '/auth/demo/login')?.body).toEqual({
      positionId: GUARDIAN_POSITION,
    });
    expect(screen.queryByRole('dialog', { name: 'Demo tour' })).not.toBeInTheDocument();
  });

  it('is not offered outside demo mode', async () => {
    const user = userEvent.setup();
    renderApp(demoApi(false).client, '/');
    await user.click(await screen.findByRole('button', { name: /^Profile:/ }));
    expect(await screen.findByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Demo tour' })).not.toBeInTheDocument();
  });
});
