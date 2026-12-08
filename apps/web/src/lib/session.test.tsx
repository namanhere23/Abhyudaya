import { beforeEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from './session';
import { fakeApi, meFor } from '../test/fake-api';
import { renderWithProviders } from '../test/render';
import { i18n } from './i18n';

beforeEach(async () => {
  await i18n.changeLanguage('en');
});
function Probe() {
  const s = useSession();
  const qc = useQueryClient();
  return (
    <div>
      <p data-testid="status">{s.status}</p>
      <p data-testid="position">{s.me?.position.id}</p>
      <p data-testid="error">{String(s.identityError)}</p>
      <button
        onClick={() => {
          qc.setQueryData(['private-athlete'], 'private old data');
          void s.switchPosition('position-b').catch(() => undefined);
        }}
      >
        Switch
      </button>
      <button
        onClick={() =>
          void s.changeIdentity(() => s.client.auth.demoLogin('position-b')).catch(() => undefined)
        }
      >
        Persona
      </button>
      <button onClick={() => void s.signOut()}>Sign out</button>
      <button
        onClick={() =>
          document.body.setAttribute('data-private-cache', String(qc.getQueryData(['private-athlete'])))
        }
      >
        Inspect cache
      </button>
    </div>
  );
}
describe('session authority changes', () => {
  it('clears the old scoped cache before switching and revalidates the new position', async () => {
    const a = meFor('coach', { 'training.record': 'own' });
    const b = { ...a, position: { ...a.position, id: 'position-b' } };
    let current = a;
    const api = fakeApi(
      {
        'GET /me': () => ({ status: 200, body: current }),
        'POST /auth/switch-position': () => {
          current = b;
          return { status: 200, body: { accessToken: 'b', refreshToken: 'refresh-b', position: b.position } };
        },
      },
      { signedIn: true },
    );
    renderWithProviders(<Probe />, { client: api.client });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'));
    await userEvent.click(screen.getByText('Switch'));
    await waitFor(() => expect(screen.getByTestId('position')).toHaveTextContent('position-b'));
    await userEvent.click(screen.getByText('Inspect cache'));
    expect(document.body.getAttribute('data-private-cache')).toBe('undefined');
    expect(screen.getByTestId('error')).toHaveTextContent('false');
  });
  it('persists a rejected-switch error while revalidating the prior session', async () => {
    const me = meFor('coach', {});
    const api = fakeApi(
      {
        'GET /me': () => ({ status: 200, body: me }),
        'POST /auth/switch-position': () => ({
          status: 403,
          body: { title: 'Denied', status: 403, type: '/denied' },
        }),
      },
      { signedIn: true },
    );
    renderWithProviders(<Probe />, { client: api.client });
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('ready'));
    await userEvent.click(screen.getByText('Switch'));
    await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent('true'));
    expect(screen.getByTestId('position')).toHaveTextContent(me.position.id);
    expect(screen.getByTestId('status')).toHaveTextContent('ready');
  });
});
