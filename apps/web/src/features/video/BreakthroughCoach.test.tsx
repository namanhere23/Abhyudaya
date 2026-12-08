import { expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeApi, meFor } from '../../test/fake-api';
import { renderWithProviders } from '../../test/render';
import { BreakthroughCoach } from './BreakthroughCoach';
import { i18n } from '../../lib/i18n';

it('keeps measured timestamps and counts available when replay footage is unavailable', async () => {
  await i18n.changeLanguage('en');
  const base = '/portal/athletes/athlete/push-up-challenges';
  const example = {
    rep: 3,
    before: { startFrame: 32, bottomFrame: 45, endFrame: 64 },
    after: { startFrame: 40, bottomFrame: 60, endFrame: 84 },
    focus: 1,
    beforeIssue: true,
    afterIssue: false,
  };
  const { client, calls } = fakeApi(
    {
      'GET /me': () => ({ status: 200, body: meFor('athlete', { 'portal.view': 'own' }) }),
      ['GET ' + base]: () => ({
        status: 200,
        body: {
          recordings: [],
          poseModel: { version: 'pose', wasmUrl: 'wasm', modelUrl: 'model' },
          challenges: [
            {
              id: 'exp',
              state: 'evaluated',
              baselineId: 'a',
              videoId: 'v1',
              fps: 30,
              modelVersion: 'pose',
              suggested: 'hipsLow',
              selected: 'hipsLow',
              options: [{ cue: 'hipsLow', reps: [3] }],
              trials: [
                {
                  videoId: 'v2',
                  fps: 60,
                  tried: true,
                  comparison: {
                    outcome: 'improved',
                    reason: 'comparable',
                    matched: 3,
                    before: 1,
                    after: 0,
                    excluded: 0,
                    attempts: [{ rep: 3, before: true, after: false }],
                    example,
                  },
                },
              ],
            },
          ],
        },
      }),
    },
    { signedIn: true },
  );
  renderWithProviders(<BreakthroughCoach athlete="athlete" portal />, { client });
  expect(
    await screen.findByText(/Of 3 matched attempts, 1 were flagged before and 0 after/),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Approve cue' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByText('Compare each attempt'));
  expect(within(screen.getByRole('table')).getByText('Flagged')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Breakthrough Replay' }));
  const replay = screen.getByRole('region', { name: 'Breakthrough Replay' });
  expect(within(replay).getByText(/attempt 3.*1.50 s.*1.00 s/i)).toBeInTheDocument();
  expect(await within(replay).findAllByText(/clip is unavailable/i)).toHaveLength(2);
  expect(within(replay).getByRole('button', { name: 'Play narrated replay' })).toBeDisabled();
  expect(calls.filter((c) => c.path.includes('/file/')).map((c) => c.path)).toEqual([
    base + '/exp/file/v1',
    base + '/exp/file/v2',
  ]);
});
